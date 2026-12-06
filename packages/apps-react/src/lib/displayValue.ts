/** Ported from the AgentRuntime Console. */
import type { SurfaceBinding } from "@agentruntime-labs/apps-js";
import { isBindValue } from "./document";

function emptyMessageForBinding(bind: SurfaceBinding): string {
    const source = String(bind.source ?? "");
    switch (source) {
        case "workflow.run":
            return "Start a run to see status";
        case "workflow.node.output":
            return bind.node_id
                ? "Waiting for step output — start a run or open with ?run_id=…"
                : "Pick a workflow step, then start a run";
        case "workflow.node.state":
            return bind.node_id
                ? "No step status yet — start a run to see gate state"
                : "Pick a gate step, then start a run";
        case "database.query":
            return "No rows — check the query or browse view params";
        case "connection.read":
            return "No connection data — verify connection id and tool";
        case "tenant.config":
            return "Set this key in App Studio → Config";
        case "static":
            return "—";
        default:
            return "—";
    }
}

export function formatSurfaceDisplayValue(value: unknown): string {
    if (value === undefined || value === null) return "";
    if (isBindValue(value)) {
        const bind = (value as { bind: SurfaceBinding }).bind;
        return emptyMessageForBinding(bind);
    }
    if (typeof value === "string") return value;
    if (typeof value === "number" || typeof value === "boolean") return String(value);
    if (typeof value === "object") {
        try {
            return JSON.stringify(value, null, 2);
        } catch {
            return String(value);
        }
    }
    return String(value);
}

/** True when a resolved binding value is still the placeholder empty state. */
export function isUnresolvedBindingDisplay(value: unknown, display: string): boolean {
    if (!isBindValue(value)) return false;
    const bind = (value as { bind: SurfaceBinding }).bind;
    return display === emptyMessageForBinding(bind);
}
