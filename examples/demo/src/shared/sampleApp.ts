import type { SurfaceComponentNode, SurfaceViewDocument } from "@agentruntime-labs/apps-react";

/** A two-screen app document, in the shape App Studio saves (static rows instead of a database query). */

const ordersRoot: SurfaceComponentNode = {
    id: "page_root",
    kind: "Stack",
    props: { direction: "vertical", gap: 16 },
    children: [
        { id: "lblTitle", kind: "Text", props: { content: "Orders", variant: "heading" } },
        {
            id: "lblHelp",
            kind: "Text",
            props: {
                content:
                    "Pick an order, then refund it or open its page. Row 1044 holds a javascript: link: pick it and press “Test the link check” to see the app refuse it.",
                variant: "muted",
            },
        },
        {
            id: "kpis",
            kind: "Grid",
            props: { columns: 3 },
            children: [
                { id: "mOpen", kind: "Metric", props: { label: "Open orders", value: "3" } },
                { id: "mValue", kind: "Metric", props: { label: "Value", value: "€ 412.50" } },
                { id: "mStatus", kind: "Badge", props: { label: "Synced 2 min ago" } },
            ],
        },
        {
            id: "orders",
            kind: "Table",
            props: {
                title: "Recent orders",
                selectable: true,
                columns: [
                    { key: "id", label: "Order" },
                    { key: "customer", label: "Customer" },
                    { key: "total", label: "Total" },
                    { key: "status", label: "Status" },
                ],
                rows: [
                    { id: 1041, customer: "Ada Lovelace", total: 129.0, status: "paid" },
                    { id: 1042, customer: "Grace Hopper", total: 54.5, status: "paid" },
                    { id: 1043, customer: "Katherine Johnson", total: 229.0, status: "shipped" },
                    { id: 1044, customer: "javascript:alert('row value')", total: 0, status: "test row" },
                ],
            },
            events: {
                onRowClick: {
                    steps: [{ type: "ui.message", text: "Picked order {{selected.orders.id}} for {{selected.orders.customer}}.", tone: "info" }],
                },
            },
        },
        {
            id: "actions",
            kind: "Stack",
            props: { direction: "horizontal", gap: 8 },
            children: [
                {
                    id: "btnRefund",
                    kind: "Button",
                    props: { label: "Refund order" },
                    events: {
                        onClick: {
                            steps: [
                                {
                                    type: "workflow.run",
                                    workflow_ref: "wf_refund_order",
                                    params: { order_id: "{{selected.orders.id}}", reason: "Refund for {{selected.orders.customer}}" },
                                },
                                { type: "ui.message", text: "Refund started for order {{selected.orders.id}}.", tone: "success" },
                            ],
                            options: { confirm: "Refund this order?", error_message: "The refund didn't start. Try again in a moment." },
                        },
                    },
                },
                {
                    id: "btnOpen",
                    kind: "Button",
                    props: { label: "Open order page", variant: "outline" },
                    events: { onClick: { steps: [{ type: "ui.open_url", url: "https://example.com/orders/{{selected.orders.id}}" }] } },
                },
                {
                    id: "btnOpenRaw",
                    kind: "Button",
                    props: { label: "Test the link check", variant: "ghost" },
                    events: { onClick: { steps: [{ type: "ui.open_url", url: "{{selected.orders.customer}}" }] } },
                },
                {
                    id: "btnNew",
                    kind: "Button",
                    props: { label: "New request", variant: "secondary" },
                    events: { onClick: { steps: [{ type: "ui.navigate", view_id: "request" }] } },
                },
            ],
        },
    ],
};

/** A canvas (absolute-layout) screen, as App Studio draws it; the renderer flows it into rows. */
const requestRoot: SurfaceComponentNode = {
    id: "page_root",
    kind: "Stack",
    props: { layoutMode: "absolute", gap: 0, padding: 0, direction: "vertical" },
    children: [
        { id: "lblTitle", kind: "Text", props: { content: "New support request", variant: "heading" }, layout: { x: 24, y: 24, w: 360, h: 40 } },
        {
            id: "txtSubject",
            kind: "TextField",
            props: { label: "Subject", editable: true, required: true, placeholder: "What's wrong?", workflow_input: { param: "subject" } },
            layout: { x: 24, y: 76, w: 360, h: 72 },
        },
        {
            id: "ddlPriority",
            kind: "Select",
            props: {
                label: "Priority",
                editable: true,
                required: true,
                placeholder: "Choose…",
                options: [
                    { value: "low", label: "Low" },
                    { value: "normal", label: "Normal" },
                    { value: "urgent", label: "Urgent" },
                ],
                workflow_input: { param: "priority" },
            },
            layout: { x: 24, y: 160, w: 170, h: 72 },
        },
        {
            id: "dtDue",
            kind: "TextField",
            props: { label: "Due", inputType: "date", editable: true, workflow_input: { param: "due" } },
            layout: { x: 214, y: 160, w: 170, h: 72 },
        },
        {
            id: "txtDetails",
            kind: "TextArea",
            props: { label: "Details", editable: true, rows: 3, workflow_input: { param: "details" } },
            layout: { x: 24, y: 244, w: 360, h: 120 },
        },
        { id: "rating", kind: "Rating", props: { label: "How urgent does it feel?" }, layout: { x: 24, y: 376, w: 360, h: 56 } },
        {
            id: "swNotify",
            kind: "Switch",
            props: { label: "Email me updates", editable: true, workflow_input: { param: "notify" } },
            layout: { x: 24, y: 444, w: 360, h: 32 },
        },
        {
            id: "chkTerms",
            kind: "Checkbox",
            props: { label: "I agree to the support terms", editable: true, required: true },
            layout: { x: 24, y: 484, w: 360, h: 32 },
        },
        {
            id: "btnBack",
            kind: "Button",
            props: { label: "Back", variant: "outline" },
            events: { onClick: { steps: [{ type: "ui.navigate", view_id: "orders" }] } },
            layout: { x: 24, y: 532, w: 120, h: 40 },
        },
        {
            id: "btnSubmit",
            kind: "Button",
            props: { label: "Send request" },
            events: {
                onClick: {
                    steps: [
                        { type: "workflow.run", workflow_ref: "wf_support_intake", collect_workflow_inputs: true },
                        { type: "ui.message", text: "Request sent. We'll be in touch.", tone: "success" },
                    ],
                },
            },
            layout: { x: 164, y: 532, w: 220, h: 40 },
        },
    ],
};

export const sampleViews: Record<string, SurfaceViewDocument> = {
    orders: { schema_version: "1", id: "orders", name: "Orders", workflows: [{ workflow_ref: "wf_refund_order" }], root: ordersRoot },
    request: { schema_version: "1", id: "request", name: "New request", workflows: [{ workflow_ref: "wf_support_intake" }], root: requestRoot },
};
