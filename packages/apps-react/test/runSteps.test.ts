import { describe, expect, it, vi } from "vitest";
import type { SurfaceStep } from "@agentruntime-labs/apps-js";
import {
    ROW_HANDLE_KEY,
    UNSAFE_LINK_MESSAGE,
    emptyRequiredFields,
    errorFromResponse,
    isSafeOpenUrl,
    pickedRowProblem,
    resolveSelectedTokens,
    runEventSteps,
    safeLinkHref,
    sameRow,
    type StepRunner,
} from "../src";
import { stack } from "./fixtures";

function runner(overrides: Partial<StepRunner> = {}): StepRunner {
    return {
        runServerStep: vi.fn(async () => ({ run_id: "run_1" })),
        showMessage: vi.fn(),
        navigate: vi.fn(),
        openUrl: vi.fn(),
        setValue: vi.fn(),
        refresh: vi.fn(),
        tableName: (id) => (id === "orders" ? "Orders" : id),
        ...overrides,
    };
}

const picked = { orders: { id: 7, customer: "Grace", total: 12.5, paid: false } };

describe("picked-row references", () => {
    it("fills {{selected.<table>.<column>}} before a step runs, keeping types for exact references", async () => {
        const r = runner();
        const steps: SurfaceStep[] = [
            {
                type: "workflow.run",
                workflow_ref: "wf_refund",
                params: { order_id: "{{selected.orders.id}}", paid: "{{ selected.orders.paid }}", note: "Refund for {{selected.orders.customer}} ({{selected.orders.total}})" },
            },
        ];
        const result = await runEventSteps(steps, {}, r, "live", picked);
        expect(result.ok).toBe(true);
        expect(r.runServerStep).toHaveBeenCalledWith({
            type: "workflow.run",
            workflow_ref: "wf_refund",
            params: { order_id: 7, paid: false, note: "Refund for Grace (12.5)" },
        });
    });

    it("runs nothing until the referenced table has a picked row", async () => {
        const r = runner();
        const steps: SurfaceStep[] = [{ type: "ui.message", text: "Hi {{selected.orders.customer}}" }];
        const result = await runEventSteps(steps, {}, r, "live", {});
        expect(result.ok).toBe(false);
        expect(r.showMessage).toHaveBeenCalledWith("Pick a row in Orders first.", "warning");
        expect(r.runServerStep).not.toHaveBeenCalled();
    });

    it("reads a missing cell as empty text", () => {
        expect(resolveSelectedTokens("{{selected.orders.nope}}", picked)).toBe("");
        expect(resolveSelectedTokens("x{{selected.orders.nope}}y", picked)).toBe("xy");
    });

    it("matches rows by content without their handles, which change when the server signs them again", () => {
        expect(sameRow({ name: "a", [ROW_HANDLE_KEY]: "old" }, { name: "a", [ROW_HANDLE_KEY]: "new" })).toBe(true);
        expect(sameRow({ name: "a", [ROW_HANDLE_KEY]: "old" }, { name: "b", [ROW_HANDLE_KEY]: "old" })).toBe(false);
    });
});

describe("picked rows the server refuses", () => {
    const refund: SurfaceStep[] = [{ type: "workflow.run", workflow_ref: "wf", params: { order_id: "{{selected.orders.id}}" } }];

    it("clears the picked row and reloads the table when the row changed", async () => {
        const r = runner({ runServerStep: vi.fn(async () => Promise.reject(errorFromResponse(409, { error: "row_changed", message: "gone" }))) });
        const result = await runEventSteps(refund, { error_message: "Custom failure" }, r, "live", picked);
        expect(result.ok).toBe(false);
        expect(r.setValue).toHaveBeenCalledWith("orders", null);
        expect(r.refresh).toHaveBeenCalledTimes(1);
        expect(r.showMessage).toHaveBeenCalledWith("That row has changed or is no longer there. The table is up to date now; pick the row again.", "warning");
    });

    it("asks for the row again when the server can't vouch for it", async () => {
        const r = runner({ runServerStep: vi.fn(async () => Promise.reject(errorFromResponse(400, { error: "row_not_picked" }))) });
        await runEventSteps(refund, {}, r, "live", picked);
        expect(r.setValue).toHaveBeenCalledWith("orders", null);
        expect(r.refresh).not.toHaveBeenCalled();
        expect(r.showMessage).toHaveBeenCalledWith("Pick the row again.", "warning");
    });

    it("reads the code from typed errors and from the Console's error shape", () => {
        expect(pickedRowProblem(errorFromResponse(409, { error: "row_changed" }))).toBe("row_changed");
        expect(pickedRowProblem(Object.assign(new Error("x"), { data: { error: "row_not_picked" } }))).toBe("row_not_picked");
        expect(pickedRowProblem(errorFromResponse(403, { error: "action_not_defined" }))).toBeNull();
        expect(pickedRowProblem(null)).toBeNull();
    });
});

describe("ui steps", () => {
    it("runs ui steps in order and stops at the first failure with the event's message", async () => {
        const r = runner({ runServerStep: vi.fn(async () => Promise.reject(new Error("boom"))) });
        const steps: SurfaceStep[] = [
            { type: "ui.set_value", component_id: "note", value: "x" },
            { type: "workflow.run", workflow_ref: "wf" },
            { type: "ui.navigate", view_id: "done" },
        ];
        const result = await runEventSteps(steps, { error_message: "Couldn't send it." }, r, "live");
        expect(result.ok).toBe(false);
        expect(result.log.map((e) => e.status)).toEqual(["done", "failed"]);
        expect(r.setValue).toHaveBeenCalledWith("note", "x");
        expect(r.navigate).not.toHaveBeenCalled();
        expect(r.showMessage).toHaveBeenCalledWith("Couldn't send it.", "error");
    });

    it("says a refusal is a refusal, and keeps 'try again' for failures that can pass", async () => {
        const failWith = async (err: unknown) => {
            const r = runner({ runServerStep: vi.fn(async () => Promise.reject(err)) });
            await runEventSteps([{ type: "workflow.run", workflow_ref: "wf" }], {}, r, "live");
            return (r.showMessage as ReturnType<typeof vi.fn>).mock.calls[0]?.[0];
        };
        expect(await failWith(errorFromResponse(403, { error: "actions_disabled" }))).toBe("You don't have permission to do that here.");
        expect(await failWith(errorFromResponse(409, { error: "task_already_completed" }))).toContain("already handled");
        expect(await failWith(errorFromResponse(503, {}))).toBe("That didn't go through. Try again in a moment.");
        expect(await failWith(new Error("offline"))).toBe("That didn't go through. Try again in a moment.");
    });

    it("opens http and https links", async () => {
        const r = runner();
        await runEventSteps([{ type: "ui.open_url", url: " https://example.test/orders/{{selected.orders.id}} " }], {}, r, "live", picked);
        expect(r.openUrl).toHaveBeenCalledWith("https://example.test/orders/7");
    });

    it("refuses other schemes, including ones that come from row values", async () => {
        for (const url of ["javascript:alert(1)", "{{selected.orders.link}}", "data:text/html,<script>1</script>", "/relative/path", "JaVaScRiPt:alert(1)"]) {
            const r = runner();
            const values = { orders: { id: 1, link: "javascript:alert(document.cookie)" } };
            const result = await runEventSteps([{ type: "ui.open_url", url }], {}, r, "live", values);
            expect(result.ok, url).toBe(false);
            expect(result.log[0].detail).toMatch(/Only http and https links/);
            expect(r.openUrl).not.toHaveBeenCalled();
            expect(r.showMessage).toHaveBeenCalledWith(UNSAFE_LINK_MESSAGE, "warning");
        }
    });

    it("skips server steps in test mode without a tester", async () => {
        const r = runner();
        const result = await runEventSteps([{ type: "workflow.cancel", workflow_ref: "wf" }], {}, r, "test");
        expect(result.log[0].status).toBe("skipped");
        expect(r.runServerStep).not.toHaveBeenCalled();
    });
});

describe("url checks", () => {
    it("allows only absolute http(s) for open_url", () => {
        expect(isSafeOpenUrl("https://a.test")).toBe(true);
        expect(isSafeOpenUrl("http://a.test/x?y=1")).toBe(true);
        expect(isSafeOpenUrl("javascript:alert(1)")).toBe(false);
        expect(isSafeOpenUrl("mailto:a@b.test")).toBe(false);
        expect(isSafeOpenUrl("//a.test")).toBe(false);
        expect(isSafeOpenUrl(42)).toBe(false);
    });

    it("keeps safe link hrefs and blanks the rest", () => {
        expect(safeLinkHref("https://a.test")).toBe("https://a.test");
        expect(safeLinkHref("mailto:a@b.test")).toBe("mailto:a@b.test");
        expect(safeLinkHref("/orders/1")).toBe("/orders/1");
        expect(safeLinkHref(" javascript:alert(1)")).toBe("#");
        expect(safeLinkHref("vbscript:x")).toBe("#");
        expect(safeLinkHref({ bind: {} })).toBe("#");
    });
});

describe("required fields", () => {
    it("lists required inputs that are empty, unchecked or blank", () => {
        const root = stack([
            { id: "name", kind: "TextField", props: { label: "Name", required: true } },
            { id: "agree", kind: "Checkbox", props: { label: "I agree", required: true } },
            { id: "notes", kind: "TextArea", props: { label: "Notes" } },
            { id: "size", kind: "Select", props: { label: "Size", required: true, value: "m" } },
        ]);
        expect(emptyRequiredFields(root, { name: "  " })).toEqual([
            { id: "name", name: "Name" },
            { id: "agree", name: "I agree" },
        ]);
        expect(emptyRequiredFields(root, { name: "Ada", agree: true })).toEqual([]);
    });
});
