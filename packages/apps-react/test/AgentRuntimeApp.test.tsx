import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
    AgentRuntimeApp,
    AgentRuntimeProvider,
    NotFoundError,
    UNSAFE_LINK_MESSAGE,
    createMockTransport,
    type ActionParams,
    type SurfaceComponentNode,
    type Transport,
} from "../src";
import { ordersTable, stack } from "./fixtures";

const formScreen = stack([
    { id: "txtName", kind: "TextField", props: { label: "Name", editable: true, required: true, workflow_input: { param: "name" } } },
    {
        id: "btnSend",
        kind: "Button",
        props: { label: "Send" },
        events: {
            onClick: {
                steps: [
                    { type: "workflow.run", workflow_ref: "wf_intake", collect_workflow_inputs: true },
                    { type: "ui.message", text: "Sent!", tone: "success" },
                ],
            },
        },
    },
]);

const ordersScreen = stack([
    ordersTable(
        {
            events: {
                onRowClick: {
                    steps: [{ type: "workflow.run", workflow_ref: "wf_refund", params: { order_id: "{{selected.orders.id}}", who: "{{selected.orders.customer}}" } }],
                },
            },
        },
        { selectable: true },
    ),
    {
        id: "btnOpen",
        kind: "Button",
        props: { label: "Open order" },
        events: { onClick: { steps: [{ type: "ui.open_url", url: "https://shop.example.test/orders/{{selected.orders.id}}" }] } },
    },
    {
        id: "btnBad",
        kind: "Button",
        props: { label: "Open link" },
        events: { onClick: { steps: [{ type: "ui.open_url", url: "{{selected.orders.customer}}" }] } },
    },
    {
        id: "btnCancel",
        kind: "Button",
        props: { label: "Cancel order" },
        events: {
            onClick: {
                steps: [{ type: "workflow.cancel", workflow_ref: "wf_refund" }, { type: "ui.navigate", view_id: "done" }],
                options: { confirm: "Cancel this order?" },
            },
        },
    },
]);

const doneScreen = stack([{ id: "t", kind: "Text", props: { content: "All done" } }]);

function setup(props: Partial<Parameters<typeof AgentRuntimeApp>[0]> = {}, transport?: Transport) {
    const mock = createMockTransport({ views: { form: formScreen, orders: ordersScreen, done: doneScreen }, app: { name: "Shop" } });
    const t = transport ?? mock;
    const utils = render(
        <AgentRuntimeProvider transport={t}>
            <AgentRuntimeApp app="app_1" view="form" refreshIntervalMs={0} {...props} />
        </AgentRuntimeProvider>,
    );
    return { ...utils, mock };
}

const actions = (mock: ReturnType<typeof createMockTransport>) =>
    mock.calls.filter((c): c is { method: "action"; params: ActionParams } => c.method === "action").map((c) => c.params);

describe("<AgentRuntimeApp>", () => {
    it("loads the screen through the transport inside a scoped root", async () => {
        const { container, mock } = setup();
        expect(screen.getByLabelText("Loading app")).toBeTruthy();
        expect(await screen.findByRole("button", { name: "Send" })).toBeTruthy();
        const root = container.firstElementChild as HTMLElement;
        expect(root.classList.contains("ar-app")).toBe(true);
        expect(root.getAttribute("data-ar-theme")).toBe("light");
        expect(mock.calls[0]).toMatchObject({ method: "render", params: { appId: "app_1", viewId: "form" } });
    });

    it("stops on an empty required field, then runs the steps and attaches the run", async () => {
        const onRunChange = vi.fn();
        const { mock } = setup({ onRunChange });
        fireEvent.click(await screen.findByRole("button", { name: "Send" }));
        expect(await screen.findByText("Fill this in")).toBeTruthy();
        expect(actions(mock)).toHaveLength(0);

        fireEvent.change(screen.getByLabelText(/Name/), { target: { value: "Ada" } });
        expect(screen.queryByText("Fill this in")).toBeNull();
        fireEvent.click(screen.getByRole("button", { name: "Send" }));

        expect(await screen.findByText("Sent!")).toBeTruthy();
        expect(actions(mock)).toEqual([
            expect.objectContaining({
                appId: "app_1",
                viewId: "form",
                componentId: "btnSend",
                event: "onClick",
                step: { type: "workflow.run", workflow_ref: "wf_intake", collect_workflow_inputs: true },
                values: { txtName: "Ada" },
            }),
        ]);
        expect(onRunChange).toHaveBeenCalledWith({ runId: "run_mock_1", taskId: undefined, workflowRef: "wf_intake" });
        // The screen reloads for the run, and the run strip shows it.
        expect(await screen.findByText("run_mock")).toBeTruthy();
        await waitFor(() =>
            expect(mock.calls.some((c) => c.method === "render" && c.params.context?.runId === "run_mock_1")).toBe(true),
        );
    });

    it("lets a button that only moves between screens past empty required fields", async () => {
        const form = stack([
            { id: "txtName", kind: "TextField", props: { label: "Name", editable: true, required: true } },
            { id: "btnBack", kind: "Button", props: { label: "Back" }, events: { onClick: { steps: [{ type: "ui.navigate", view_id: "done" }] } } },
        ]);
        setup({}, createMockTransport({ views: { form, done: doneScreen } }));
        fireEvent.click(await screen.findByRole("button", { name: "Back" }));
        expect(await screen.findByText("All done")).toBeTruthy();
        expect(screen.queryByText("Fill this in")).toBeNull();
    });

    it("runs an icon button's steps and keeps the message in view", async () => {
        const form = stack([
            { id: "txtName", kind: "TextField", props: { label: "Name", editable: true, required: true } },
            { id: "ibStar", kind: "IconButton", props: { label: "Star", icon: "★" }, events: { onClick: { steps: [{ type: "ui.message", text: "Starred", tone: "info" }] } } },
        ]);
        const { container } = setup({ messageDurationMs: 100 }, createMockTransport({ views: { form } }));
        fireEvent.click(await screen.findByRole("button", { name: "Star" }));
        expect(await screen.findByText("Starred")).toBeTruthy();
        const bar = container.querySelector('[data-ar-part="message-bar"]');
        // Pinned while scrolling, and taking no room, so nothing moves under the pointer when it comes or goes.
        expect(bar?.className).toContain("sticky");
        expect(bar?.className).toContain("h-0");
        expect(bar?.querySelector('[data-ar-part="message"]')?.textContent).toContain("Starred");
        await waitFor(() => expect(screen.queryByText("Starred")).toBeNull());
    });

    it("keeps warnings until they're dismissed", async () => {
        const form = stack([
            { id: "btnWarn", kind: "Button", props: { label: "Warn" }, events: { onClick: { steps: [{ type: "ui.message", text: "Careful", tone: "warning" }] } } },
        ]);
        setup({ messageDurationMs: 50 }, createMockTransport({ views: { form } }));
        fireEvent.click(await screen.findByRole("button", { name: "Warn" }));
        expect(await screen.findByText("Careful")).toBeTruthy();
        await new Promise((resolve) => setTimeout(resolve, 150));
        expect(screen.getByText("Careful")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Dismiss" }));
        expect(screen.queryByText("Careful")).toBeNull();
    });

    it("picks a row and fills {{selected…}} in the row-click step", async () => {
        const { mock } = setup({ view: "orders" });
        fireEvent.click((await screen.findByText("Grace")).closest("tr")!);
        await waitFor(() => expect(actions(mock)).toHaveLength(1));
        expect(actions(mock)[0]).toMatchObject({
            componentId: "orders",
            event: "onRowClick",
            step: { type: "workflow.run", workflow_ref: "wf_refund", params: { order_id: 2, who: "Grace" } },
            values: { orders: { id: 2, customer: "Grace" } },
        });
    });

    it("sends the picked row's handle back, and clears the pick and reloads when the server says the row changed", async () => {
        let rows = [
            { id: 1, customer: "Ada" },
            { id: 2, customer: "Grace" },
        ];
        const mock = createMockTransport({
            views: { orders: ordersScreen },
            rowHandles: true,
            onRender: (_, response) => {
                const table = response.tree.children![0];
                table.props = { ...table.props, rows: rows.map((row) => ({ ...row })) };
                return response;
            },
        });
        setup({ view: "orders" }, mock);

        fireEvent.click((await screen.findByText("Grace")).closest("tr")!);
        await waitFor(() => expect(actions(mock)).toHaveLength(1));
        expect((actions(mock)[0].values.orders as Record<string, unknown>).__row_handle).toEqual(expect.stringMatching(/^mock\.orders\.orders\./));
        expect(screen.queryByText(/__row_handle|mock\.orders/)).toBeNull();

        // The run attached; Grace's order disappears, and a click on the stale row is refused with row_changed.
        await screen.findByText("run_mock");
        rows = rows.filter((row) => row.id !== 2);
        const staleGrace = (screen.getByText("Grace").closest("tr") as HTMLElement);
        const rendersBefore = mock.calls.filter((c) => c.method === "render").length;
        fireEvent.click(staleGrace);
        expect(await screen.findByText("That row has changed or is no longer there. The table is up to date now; pick the row again.")).toBeTruthy();
        await waitFor(() => expect(screen.queryByText("Grace")).toBeNull());
        expect(mock.calls.filter((c) => c.method === "render").length).toBeGreaterThan(rendersBefore);
        expect(screen.getByText("Ada").closest("tr")!.getAttribute("aria-selected")).toBe("false");
    });

    it("asks to pick a row first when a step needs one", async () => {
        const openUrl = vi.fn();
        setup({ view: "orders", openUrl });
        fireEvent.click(await screen.findByRole("button", { name: "Open order" }));
        expect(await screen.findByText("Pick a row in Orders first.")).toBeTruthy();
        expect(openUrl).not.toHaveBeenCalled();
    });

    it("opens http(s) links with the picked row, and refuses other schemes", async () => {
        const openUrl = vi.fn();
        const views = {
            orders: stack([
                ordersTable({}, { selectable: true, rows: [{ id: 2, customer: "javascript:alert(1)" }] }),
                ...ordersScreen.children!.filter((n) => n.kind === "Button"),
            ]),
        };
        setup({ view: "orders", openUrl }, createMockTransport({ views }));
        fireEvent.click((await screen.findByText("javascript:alert(1)")).closest("tr")!);
        fireEvent.click(screen.getByRole("button", { name: "Open order" }));
        await waitFor(() => expect(openUrl).toHaveBeenCalledWith("https://shop.example.test/orders/2"));

        fireEvent.click(screen.getByRole("button", { name: "Open link" }));
        expect(await screen.findByText(UNSAFE_LINK_MESSAGE)).toBeTruthy();
        expect(openUrl).toHaveBeenCalledTimes(1);
    });

    it("asks the confirm question, runs nothing on Not yet, and navigates after Continue", async () => {
        const onNavigate = vi.fn();
        const { mock } = setup({ view: "orders", onNavigate });
        fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
        const dialog = await screen.findByRole("alertdialog", { name: "Cancel this order?" });
        expect(dialog.closest(".ar-app")).toBeTruthy();
        fireEvent.click(screen.getByRole("button", { name: "Not yet" }));
        expect(screen.queryByRole("alertdialog")).toBeNull();
        expect(actions(mock)).toHaveLength(0);

        fireEvent.click(screen.getByRole("button", { name: "Cancel order" }));
        fireEvent.click(await screen.findByRole("button", { name: "Continue" }));
        expect(await screen.findByText("All done")).toBeTruthy();
        expect(actions(mock)[0].step).toEqual({ type: "workflow.cancel", workflow_ref: "wf_refund" });
        expect(onNavigate).toHaveBeenCalledWith("done");
    });

    it("says what's missing before asking the confirm question", async () => {
        const views = {
            orders: stack([
                ordersTable({}, { selectable: true }),
                {
                    id: "btnRefund",
                    kind: "Button",
                    props: { label: "Refund" },
                    events: {
                        onClick: {
                            steps: [{ type: "workflow.run", workflow_ref: "wf_refund", params: { order_id: "{{selected.orders.id}}" } }],
                            options: { confirm: "Refund this order?" },
                        },
                    },
                },
            ]),
        };
        const mock = createMockTransport({ views });
        setup({ view: "orders" }, mock);
        fireEvent.click(await screen.findByRole("button", { name: "Refund" }));
        expect(await screen.findByText("Pick a row in Orders first.")).toBeTruthy();
        expect(screen.queryByRole("alertdialog")).toBeNull();

        fireEvent.click(screen.getByText("Grace").closest("tr")!);
        fireEvent.click(screen.getByRole("button", { name: "Refund" }));
        expect(await screen.findByRole("alertdialog", { name: "Refund this order?" })).toBeTruthy();
        expect(actions(mock)).toHaveLength(0);
    });

    it("uses a custom confirm when given", async () => {
        const confirm = vi.fn(async () => false);
        const { mock } = setup({ view: "orders", confirm });
        fireEvent.click(await screen.findByRole("button", { name: "Cancel order" }));
        await waitFor(() => expect(confirm).toHaveBeenCalledWith("Cancel this order?"));
        expect(screen.queryByRole("alertdialog")).toBeNull();
        expect(actions(mock)).toHaveLength(0);
    });

    it("reports a failed action with the event's message and onError", async () => {
        const onError = vi.fn();
        const mock = createMockTransport({
            views: { form: formScreen },
            onAction: () => Promise.reject(new Error("workflow service down")),
        });
        setup({ onError }, mock);
        fireEvent.change(await screen.findByLabelText(/Name/), { target: { value: "Ada" } });
        fireEvent.click(screen.getByRole("button", { name: "Send" }));
        expect(await screen.findByText("That didn't go through. Try again in a moment.")).toBeTruthy();
        expect(onError).toHaveBeenCalledWith(expect.objectContaining({ message: "workflow service down" }));
        expect(screen.queryByText("Sent!")).toBeNull();
    });

    it("shows a plain error with Retry when the screen can't load", async () => {
        let fail = true;
        const base = createMockTransport({ views: { form: formScreen } });
        const transport: Transport = {
            ...base,
            render: (params) => (fail ? Promise.reject(new NotFoundError("view missing")) : base.render(params)),
        };
        setup({}, transport);
        expect(await screen.findByText(/wasn't found/)).toBeTruthy();
        fail = false;
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
        expect(await screen.findByRole("button", { name: "Send" })).toBeTruthy();
    });

    it("keeps the screen up when a refresh fails, with a notice", async () => {
        let fail = false;
        const refreshScreen = stack([{ id: "btnReload", kind: "Button", props: { label: "Reload" }, events: { onClick: { steps: [{ type: "ui.refresh" }] } } }]);
        const base = createMockTransport({ views: { form: refreshScreen } });
        const transport: Transport = {
            ...base,
            render: (params) => (fail ? Promise.reject(new Error("bad gateway")) : base.render(params)),
        };
        setup({}, transport);
        fail = true;
        fireEvent.click(await screen.findByRole("button", { name: "Reload" }));
        expect(await screen.findByText(/Couldn't refresh this screen/)).toBeTruthy();
        expect(screen.getByRole("button", { name: "Reload" })).toBeTruthy();
        fail = false;
        fireEvent.click(screen.getByRole("button", { name: "Retry" }));
        await waitFor(() => expect(screen.queryByText(/Couldn't refresh this screen/)).toBeNull());
    });

    it("explains read-only and closed screens in plain words, not server codes", async () => {
        const cases: [string, string, string][] = [
            ["read_only", "embed_browse", "This screen is view-only here."],
            ["read_only", "run_in_progress", "The workflow is still working on this. The screen updates when it's your turn."],
            ["closed", "completed", "This run has finished. There's nothing left to do here."],
            ["closed", "cancelled", "This run was cancelled."],
            ["closed", "", "This step is closed — nothing left to do here."],
            ["read_only", "Waiting for Finance to approve.", "Waiting for Finance to approve."],
        ];
        for (const [mode, reason, text] of cases) {
            const transport = createMockTransport({
                views: { form: formScreen },
                onRender: (_, response) => ({ ...response, interaction: { mode: mode as "read_only", reason } }),
            });
            const { unmount } = setup({}, transport);
            expect(await screen.findByText(text)).toBeTruthy();
            expect(screen.queryByText(reason === text || !reason ? "__none__" : reason)).toBeNull();
            unmount();
        }
    });

    it("doesn't crash on a render response without interaction or tree", async () => {
        const transport: Transport = { ...createMockTransport({ views: {} }), render: async () => ({}) as never };
        setup({}, transport);
        expect(await screen.findByText("This screen is empty.")).toBeTruthy();
    });

    it("shows the app's screen tabs and opens its default screen", async () => {
        const mock = createMockTransport({
            views: { form: formScreen, done: doneScreen },
            app: { defaultViewId: "done", navigation: [{ label: "Form", view_id: "form" }, { label: "Done", view_id: "done" }] },
        });
        render(
            <AgentRuntimeProvider transport={mock}>
                <AgentRuntimeApp app="app_1" navigation="app" refreshIntervalMs={0} />
            </AgentRuntimeProvider>,
        );
        expect(await screen.findByText("All done")).toBeTruthy();
        expect(screen.getByRole("button", { name: "Done" }).getAttribute("aria-current")).toBe("page");
        fireEvent.click(screen.getByRole("button", { name: "Form" }));
        expect(await screen.findByRole("button", { name: "Send" })).toBeTruthy();
    });

    it("sets a field from a ui.set_value step and runs onChange steps with the new value", async () => {
        const screenWithSelect: SurfaceComponentNode = stack([
            {
                id: "size",
                kind: "Switch",
                props: { label: "Express", editable: true },
                events: { onChange: { steps: [{ type: "ui.set_value", component_id: "note", value: "Express chosen" }] } },
            },
            { id: "note", kind: "TextField", props: { label: "Note", editable: true } },
        ]);
        setup({ view: "s" }, createMockTransport({ views: { s: screenWithSelect } }));
        fireEvent.click(await screen.findByRole("switch"));
        await waitFor(() => expect((screen.getByLabelText("Note") as HTMLInputElement).value).toBe("Express chosen"));
    });

    it("polls while a run is in progress, and stops when it ends", async () => {
        let status = "running";
        const mock = createMockTransport({
            views: { form: formScreen },
            onRender: (_, response) => ({ ...response, run: { ...response.run, status } }),
        });
        render(
            <AgentRuntimeProvider transport={mock}>
                <AgentRuntimeApp app="app_1" view="form" runId="run_live" refreshIntervalMs={20} />
            </AgentRuntimeProvider>,
        );
        await screen.findByRole("button", { name: "Send" });
        const renders = () => mock.calls.filter((c) => c.method === "render").length;
        const before = renders();
        await waitFor(() => expect(renders()).toBeGreaterThanOrEqual(before + 2));

        status = "completed";
        expect(await screen.findByText("completed")).toBeTruthy();
        const settled = renders();
        await act(() => new Promise((resolve) => setTimeout(resolve, 100)));
        expect(renders()).toBe(settled);
    });
});
