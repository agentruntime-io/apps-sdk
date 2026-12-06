/**
 * Ported from the AgentRuntime Console (picked-row refusals). One change:
 * `ui.open_url` opens only http(s) URLs, since links can contain row values.
 */
import type { SurfaceComponentNode, SurfaceEventOptions, SurfaceStep } from "@agentruntime-labs/apps-js";
import { walkNodes } from "./document";
import { isServerStep } from "./eventSteps";
import { isInputKind, nodeDisplayName } from "./nodeNames";
import { resolveSelectedTokens, selectedRow, tablesReferencedIn } from "./rowSelection";
import { isSafeOpenUrl } from "./safeUrl";

export type StepLogEntry = {
    step: SurfaceStep;
    status: "done" | "tested" | "skipped" | "failed";
    detail?: string;
    result?: Record<string, unknown>;
};

export type StepRunner = {
    /** Real run of a workflow step (live mode). */
    runServerStep: (step: SurfaceStep) => Promise<Record<string, unknown>>;
    /** Test mode: check a workflow step without running it. Returns a short description of what would happen. */
    testServerStep?: (step: SurfaceStep) => Promise<{ ok: boolean; detail: string; result?: Record<string, unknown> }>;
    showMessage: (text: string, tone: "success" | "info" | "warning" | "error") => void;
    navigate: (viewId: string) => void;
    openUrl: (url: string) => void;
    setValue: (componentId: string, value: unknown) => void;
    refresh: () => void;
    /** Display name of a table, for “Pick a row in … first”. */
    tableName?: (tableId: string) => string;
};

export type RunStepsResult = { ok: boolean; log: StepLogEntry[]; error?: string };

/** Required fields that are still empty, by display name. */
export function emptyRequiredFields(root: SurfaceComponentNode, draft: Record<string, unknown>): { id: string; name: string }[] {
    const missing: { id: string; name: string }[] = [];
    walkNodes(root, (node) => {
        if (!isInputKind(node.kind) || !node.props?.required) return;
        const raw = node.id in draft ? draft[node.id] : node.kind === "Checkbox" || node.kind === "Switch" ? node.props?.checked : node.props?.value;
        const empty = raw === undefined || raw === null || (typeof raw === "string" && raw.trim() === "") || raw === false;
        if (empty) missing.push({ id: node.id, name: nodeDisplayName(node) });
    });
    return missing;
}

/** “Pick a row in Orders first.” when the steps read a table with no picked row in `values`; null when all are picked. */
export function unpickedRowsMessage(steps: SurfaceStep[], values: Record<string, unknown>, tableName?: (tableId: string) => string): string | null {
    const unpicked = [...tablesReferencedIn(steps)].filter((tableId) => !selectedRow(values, tableId));
    if (unpicked.length === 0) return null;
    return `Pick a row in ${unpicked.map((id) => tableName?.(id) ?? id).join(" and ")} first.`;
}

/** Shown when a `ui.open_url` step's address (often filled from a picked row) isn't an http(s) URL. */
export const UNSAFE_LINK_MESSAGE = "This link can't be opened: only web addresses (http or https) are allowed.";

function shorten(text: string, max = 60): string {
    return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

/**
 * Runs an event's steps in order. Stops at the first failure. `mode: "test"` checks workflow steps instead of running them.
 * `values` are the screen's current values; picked-row references in the steps are filled in from them, and nothing runs
 * while a table they refer to has no picked row.
 */
export async function runEventSteps(
    steps: SurfaceStep[],
    options: SurfaceEventOptions,
    runner: StepRunner,
    mode: "test" | "live",
    values: Record<string, unknown> = {},
): Promise<RunStepsResult> {
    const log: StepLogEntry[] = [];
    const message = unpickedRowsMessage(steps, values, runner.tableName);
    if (message) {
        runner.showMessage(message, "warning");
        return { ok: false, log, error: message };
    }
    for (const rawStep of steps) {
        const step = resolveSelectedTokens(rawStep, values);
        try {
            if (isServerStep(step)) {
                if (mode === "test") {
                    if (!runner.testServerStep) {
                        log.push({ step, status: "skipped", detail: "Skipped in test mode" });
                        continue;
                    }
                    const outcome = await runner.testServerStep(step);
                    log.push({ step, status: outcome.ok ? "tested" : "failed", detail: outcome.detail, result: outcome.result });
                    if (!outcome.ok) return { ok: false, log, error: outcome.detail };
                    continue;
                }
                const result = await runner.runServerStep(step);
                log.push({ step, status: "done", result });
                continue;
            }
            switch (step.type) {
                case "ui.message":
                    runner.showMessage(step.text, step.tone ?? "success");
                    break;
                case "ui.navigate":
                    runner.navigate(step.view_id);
                    break;
                case "ui.open_url":
                    // Checked after picked-row values are filled in: a row could hold "javascript:…".
                    if (!isSafeOpenUrl(step.url)) {
                        // Not a passing failure, so not the event's "try again" message.
                        const detail = `Only http and https links can be opened, not “${shorten(String(step.url ?? ""))}”.`;
                        log.push({ step, status: "failed", detail });
                        runner.showMessage(UNSAFE_LINK_MESSAGE, "warning");
                        return { ok: false, log, error: detail };
                    }
                    runner.openUrl(step.url.trim());
                    break;
                case "ui.set_value":
                    runner.setValue(step.component_id, step.value);
                    break;
                case "ui.refresh":
                    runner.refresh();
                    break;
            }
            log.push({ step, status: "done" });
        } catch (err) {
            const detail = err instanceof Error ? err.message : String(err);
            log.push({ step, status: "failed", detail });
            const rowProblem = pickedRowProblem(err);
            if (rowProblem) {
                // The server couldn't use the picked row: clear it, and reload the table when the row changed.
                for (const tableId of tablesReferencedIn(steps)) runner.setValue(tableId, null);
                if (rowProblem === "row_changed") runner.refresh();
                const message =
                    rowProblem === "row_changed"
                        ? "That row has changed or is no longer there. The table is up to date now; pick the row again."
                        : "Pick the row again.";
                runner.showMessage(message, "warning");
                return { ok: false, log, error: detail };
            }
            const message = options.error_message?.trim() || failedStepMessage(err);
            runner.showMessage(message, "error");
            return { ok: false, log, error: detail };
        }
    }
    return { ok: true, log };
}

/**
 * What to say when a step fails and the event has no message of its own. "Try again" only for failures that can
 * pass; a refusal says so, since retrying won't help. Reads `status` from the client's typed errors and from the
 * Console's API errors alike.
 */
export function failedStepMessage(err: unknown): string {
    const status = (err as { status?: unknown } | null)?.status;
    if (status === 401) return "Your session has ended. Sign in again, then try once more.";
    if (status === 403) return "You don't have permission to do that here.";
    if (status === 404) return "That workflow or run wasn't found. It may have been deleted.";
    if (status === 409) return "This was already handled, or it changed. Refresh to see where it stands.";
    return "That didn't go through. Try again in a moment.";
}

/**
 * The server's code when it can't use a picked row: changed since it was shown (409), or not one the app showed
 * (400). Read from the client's typed errors (`code`), or the Console's API error shape (`data.error`).
 */
export function pickedRowProblem(err: unknown): "row_changed" | "row_not_picked" | null {
    const source = err as { code?: unknown; data?: { error?: unknown } } | null;
    const code = source?.code ?? source?.data?.error;
    return code === "row_changed" || code === "row_not_picked" ? code : null;
}

/** Values a workflow.run step would send: each mapped field's current value. */
export function collectWorkflowInputValues(root: SurfaceComponentNode, draft: Record<string, unknown>): Record<string, unknown> {
    const params: Record<string, unknown> = {};
    walkNodes(root, (node) => {
        const wi = node.props?.workflow_input as { param?: unknown } | undefined;
        const param = wi && typeof wi.param === "string" ? wi.param : "";
        if (!param) return;
        const value =
            node.id in draft ? draft[node.id] : node.kind === "Checkbox" || node.kind === "Switch" ? node.props?.checked : node.props?.value;
        if (value !== undefined && value !== null && typeof value !== "object") params[param] = value;
        else if (value !== undefined && value !== null && !("bind" in (value as Record<string, unknown>))) params[param] = value;
    });
    return params;
}
