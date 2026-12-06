import { describe, expect, it } from "vitest";
import { ValidationError, createMockTransport, type SurfaceComponentNode, type SurfaceStep } from "../src";

let rows: Record<string, unknown>[] = [
    { id: 1, customer: "Ada" },
    { id: 2, customer: "Grace" },
];

const storedRefund: SurfaceStep = { type: "workflow.run", workflow_ref: "wf_refund", params: { order_id: "{{selected.orders.id}}" } };
// What the page sends: references already filled in.
const refund: SurfaceStep = { type: "workflow.run", workflow_ref: "wf_refund", params: { order_id: 2 } };

const screen: SurfaceComponentNode = {
    id: "page_root",
    kind: "Stack",
    children: [
        { id: "orders", kind: "Table", props: { selectable: true, columns: [{ key: "id" }], rows } },
        { id: "log", kind: "Table", props: { columns: [{ key: "id" }], rows: [{ id: 9 }] } },
        { id: "btnRefund", kind: "Button", events: { onClick: { steps: [storedRefund] } } },
    ],
};

function transport() {
    return createMockTransport({
        views: { list: screen },
        rowHandles: true,
        onRender: (_, response) => {
            const table = response.tree.children![0];
            table.props = { ...table.props, rows: rows.map((row) => ({ ...row })) };
            return response;
        },
    });
}

const tableRows = (tree: SurfaceComponentNode, index: number) => tree.children![index].props!.rows as Record<string, unknown>[];

describe("mock transport row handles", () => {
    it("signs the rows of tables people can pick, and only those", async () => {
        const t = transport();
        const first = await t.render({ appId: "a", viewId: "list" });
        const second = await t.render({ appId: "a", viewId: "list" });
        expect(tableRows(first.tree, 0)[0].__row_handle).toEqual(expect.any(String));
        expect(tableRows(second.tree, 0)[0].__row_handle).not.toBe(tableRows(first.tree, 0)[0].__row_handle);
        expect(tableRows(first.tree, 1)[0].__row_handle).toBeUndefined();
    });

    it("accepts a picked row the app showed", async () => {
        const t = transport();
        const picked = tableRows((await t.render({ appId: "a", viewId: "list" })).tree, 0)[1];
        const result = await t.action({ appId: "a", viewId: "list", componentId: "btnRefund", event: "onClick", step: refund, values: { orders: picked } });
        expect(result.run_id).toEqual(expect.any(String));
    });

    it("refuses a missing or made-up row with row_not_picked", async () => {
        const t = transport();
        await t.render({ appId: "a", viewId: "list" });
        for (const values of [{}, { orders: { id: 2, customer: "Grace" } }, { orders: { id: 2, __row_handle: "forged" } }]) {
            const err = await t.action({ appId: "a", viewId: "list", componentId: "btnRefund", event: "onClick", step: refund, values }).catch((e) => e);
            expect(err).toBeInstanceOf(ValidationError);
            expect(err.status).toBe(400);
            expect(err.code).toBe("row_not_picked");
        }
    });

    it("answers row_changed when the row is gone since it was shown", async () => {
        const t = transport();
        const picked = tableRows((await t.render({ appId: "a", viewId: "list" })).tree, 0)[1];
        // Gone on the "server" since it was shown; the action reads the table again.
        rows = rows.filter((row) => row.id !== 2);
        const err = await t.action({ appId: "a", viewId: "list", componentId: "btnRefund", event: "onClick", step: refund, values: { orders: picked } }).catch((e) => e);
        expect(err.status).toBe(409);
        expect(err.code).toBe("row_changed");
    });
});
