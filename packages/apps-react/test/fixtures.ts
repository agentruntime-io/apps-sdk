import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";

export const ordersTable = (extra: Partial<SurfaceComponentNode> = {}, props: Record<string, unknown> = {}): SurfaceComponentNode => ({
    id: "orders",
    kind: "Table",
    props: {
        title: "Orders",
        columns: [
            { key: "id", label: "Order ID" },
            { key: "customer", label: "Customer" },
        ],
        rows: [
            { id: 1, customer: "Ada" },
            { id: 2, customer: "Grace" },
        ],
        ...props,
    },
    ...extra,
});

export const stack = (children: SurfaceComponentNode[], id = "page_root"): SurfaceComponentNode => ({
    id,
    kind: "Stack",
    props: { direction: "vertical", gap: 12 },
    children,
});
