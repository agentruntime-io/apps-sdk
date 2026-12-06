import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";
import { AppRoot, BUILT_IN_KINDS, SurfaceRenderer, type PrimitiveProps } from "../src";
import { ordersTable, stack } from "./fixtures";

const rowWith = (text: string) => screen.getByText(text).closest("tr") as HTMLElement;

/** One node of every built-in kind, with enough props to show something. */
const everyPrimitive: SurfaceComponentNode[] = [
    { id: "s1", kind: "Section", props: { title: "Section title" }, children: [{ id: "s1_text", kind: "Text", props: { content: "Inside section" } }] },
    { id: "t1", kind: "Text", props: { content: "Hello text", variant: "heading" } },
    { id: "l1", kind: "Label", props: { text: "A label" } },
    { id: "b1", kind: "Badge", props: { label: "Open" } },
    { id: "btn", kind: "Button", props: { label: "Submit" } },
    { id: "ta", kind: "TextArea", props: { label: "Notes", editable: true } },
    { id: "v1", kind: "Video", props: { src: "https://example.test/v.mp4", controls: true } },
    { id: "lnk", kind: "Link", props: { label: "Docs", href: "https://example.test/docs" } },
    { id: "g1", kind: "Grid", props: { columns: 2 }, children: [{ id: "g1_a", kind: "Text", props: { content: "Grid cell" } }] },
    { id: "c1", kind: "Card", props: { title: "Card title" }, children: [] },
    { id: "li", kind: "List", children: [{ id: "li_a", kind: "Text", props: { content: "List item" } }] },
    { id: "d1", kind: "Divider" },
    { id: "m1", kind: "Metric", props: { label: "Revenue", value: "42" } },
    { id: "img", kind: "Image", props: { src: "https://example.test/i.png", alt: "Logo" } },
    { id: "tf", kind: "TextField", props: { label: "Name", editable: true, placeholder: "Your name" } },
    { id: "sel", kind: "Select", props: { label: "Size", editable: true, options: [{ value: "s", label: "Small" }] } },
    { id: "cb", kind: "Checkbox", props: { label: "Agree", editable: true } },
    { id: "sw", kind: "Switch", props: { label: "Notify", editable: true } },
    ordersTable(),
    { id: "tabs", kind: "Tabs", children: [{ id: "tabs_a", kind: "Text", props: { content: "Tab body" } }] },
    { id: "ib", kind: "IconButton", props: { label: "More", icon: "⋯" } },
    { id: "fp", kind: "FilePreview", props: { filename: "report.pdf" } },
];

describe("primitives", () => {
    it("covers every built-in kind", () => {
        expect(new Set(everyPrimitive.map((n) => n.kind)).size + 1).toBe(BUILT_IN_KINDS.length); // + the root Stack
    });

    it("renders each primitive", () => {
        const { container } = render(<SurfaceRenderer node={stack(everyPrimitive)} draft={{}} />);
        for (const text of ["Section title", "Inside section", "Hello text", "A label", "Open", "Grid cell", "Card title", "List item", "42", "report.pdf", "Tab body"]) {
            expect(screen.getByText(text)).toBeTruthy();
        }
        expect(screen.getByRole("button", { name: "Submit" })).toBeTruthy();
        expect(screen.getByLabelText("Notes").tagName).toBe("TEXTAREA");
        expect(screen.getByLabelText("Name").getAttribute("placeholder")).toBe("Your name");
        expect(screen.getByRole("combobox")).toBeTruthy();
        expect(screen.getByRole("checkbox")).toBeTruthy();
        expect(screen.getByRole("switch")).toBeTruthy();
        expect(screen.getByRole("link", { name: "Docs" }).getAttribute("href")).toBe("https://example.test/docs");
        expect(screen.getByRole("img", { name: "Logo" })).toBeTruthy();
        expect(screen.getByRole("button", { name: "More" })).toBeTruthy();
        expect(container.querySelector("video")?.getAttribute("src")).toBe("https://example.test/v.mp4");
        expect(container.querySelector("hr")).toBeTruthy();
        expect(screen.getByText("Order ID")).toBeTruthy();
        expect(screen.getByText("Grace")).toBeTruthy();
    });

    it("shows unknown kinds as unsupported", () => {
        render(<SurfaceRenderer node={{ id: "x", kind: "Map" }} />);
        expect(screen.getByText("Unsupported component: Map")).toBeTruthy();
    });

    it("lays out canvas screens as rows in their designed order", () => {
        const root: SurfaceComponentNode = {
            id: "page_root",
            kind: "Stack",
            props: { layoutMode: "absolute" },
            children: [
                { id: "below", kind: "Text", props: { content: "Second" }, layout: { x: 24, y: 200, w: 300, h: 40 } },
                { id: "above", kind: "Text", props: { content: "First" }, layout: { x: 24, y: 24, w: 300, h: 40 } },
            ],
        };
        const { container } = render(<SurfaceRenderer node={root} />);
        expect(container.querySelector('[data-surface-kind="Canvas"]')).toBeTruthy();
        const texts = [...container.querySelectorAll("p")].map((p) => p.textContent);
        expect(texts).toEqual(["First", "Second"]);
    });

    it("edits fields through onDraftChange and shows field errors", () => {
        const onDraftChange = vi.fn();
        render(
            <SurfaceRenderer
                node={stack([{ id: "tf", kind: "TextField", props: { label: "Name", editable: true, required: true } }])}
                draft={{ tf: "Ad" }}
                onDraftChange={onDraftChange}
                fieldErrors={{ tf: "Fill this in" }}
            />,
        );
        const input = screen.getByLabelText(/Name/) as HTMLInputElement;
        expect(input.value).toBe("Ad");
        expect(input.getAttribute("aria-invalid")).toBe("true");
        expect(screen.getByText("Fill this in")).toBeTruthy();
        fireEvent.change(input, { target: { value: "Ada" } });
        expect(onDraftChange).toHaveBeenCalledWith("tf", "Ada");
    });

    it("marks required checkboxes and switches and shows their errors", () => {
        render(
            <SurfaceRenderer
                node={stack([
                    { id: "terms", kind: "Checkbox", props: { label: "I agree", editable: true, required: true } },
                    { id: "notify", kind: "Switch", props: { label: "Notify me", editable: true, required: true } },
                ])}
                fieldErrors={{ terms: "Fill this in", notify: "Fill this in" }}
            />,
        );
        expect(screen.getByRole("checkbox").getAttribute("aria-invalid")).toBe("true");
        expect(screen.getByRole("switch").getAttribute("aria-invalid")).toBe("true");
        expect(screen.getAllByText("Fill this in")).toHaveLength(2);
        expect(screen.getAllByText("*")).toHaveLength(2);
    });

    it("fires a button's click through onEvent and disables it while busy or read-only", () => {
        const onEvent = vi.fn();
        const button: SurfaceComponentNode = { id: "btn", kind: "Button", props: { label: "Go" }, events: { onClick: { steps: [{ type: "ui.refresh" }] } } };
        const { rerender } = render(<SurfaceRenderer node={button} onEvent={onEvent} />);
        fireEvent.click(screen.getByRole("button", { name: "Go" }));
        expect(onEvent).toHaveBeenCalledWith(button, "onClick");

        rerender(<SurfaceRenderer node={button} onEvent={onEvent} busyIds={new Set(["btn"])} />);
        expect((screen.getByRole("button", { name: "Go" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("keeps page-only buttons working on read-only and closed screens, and disables the ones that reach a workflow", () => {
        const node = stack([
            { id: "btnBack", kind: "Button", props: { label: "Back" }, events: { onClick: { steps: [{ type: "ui.navigate", view_id: "home" }] } } },
            { id: "btnSend", kind: "Button", props: { label: "Send" }, events: { onClick: { steps: [{ type: "workflow.run", workflow_ref: "wf" }, { type: "ui.navigate", view_id: "home" }] } } },
            { id: "btnNone", kind: "Button", props: { label: "Nothing" } },
            { id: "txt", kind: "TextField", props: { label: "Name", editable: true } },
        ]);
        for (const mode of ["read_only", "closed"] as const) {
            const { unmount } = render(<SurfaceRenderer node={node} onEvent={vi.fn()} interactionMode={mode} />);
            expect((screen.getByRole("button", { name: "Back" }) as HTMLButtonElement).disabled).toBe(false);
            expect((screen.getByRole("button", { name: "Send" }) as HTMLButtonElement).disabled).toBe(true);
            expect((screen.getByRole("button", { name: "Nothing" }) as HTMLButtonElement).disabled).toBe(true);
            expect((screen.getByLabelText("Name") as HTMLInputElement).disabled).toBe(true);
            unmount();
        }
    });

    it("fires an icon button's click through onEvent too", () => {
        const onEvent = vi.fn();
        const iconButton: SurfaceComponentNode = { id: "ib", kind: "IconButton", props: { label: "Star", icon: "★" }, events: { onClick: { steps: [{ type: "ui.refresh" }] } } };
        const { rerender } = render(<SurfaceRenderer node={iconButton} onEvent={onEvent} />);
        fireEvent.click(screen.getByRole("button", { name: "Star" }));
        expect(onEvent).toHaveBeenCalledWith(iconButton, "onClick");
        rerender(<SurfaceRenderer node={iconButton} onEvent={onEvent} busyIds={new Set(["ib"])} />);
        expect((screen.getByRole("button", { name: "Star" }) as HTMLButtonElement).disabled).toBe(true);
    });

    it("shows a dash for a binding the server couldn't fill, and the builder's hint only in design mode", () => {
        const unfilled = (source: string) => ({ bind: { source, workflow_ref: "wf", node_id: "step_1", path: "note" } });
        const node = stack([
            { id: "m", kind: "Metric", props: { label: "Gate", value: unfilled("workflow.node.state") } },
            { id: "t", kind: "Text", props: { content: unfilled("workflow.node.output") } },
            { id: "b", kind: "Button", props: { label: unfilled("workflow.node.output") } },
            { id: "img", kind: "Image", props: { src: unfilled("workflow.node.output"), alt: "Pic" } },
        ]);
        const { container, rerender } = render(<SurfaceRenderer node={node} />);
        expect(container.textContent).not.toContain("[object Object]");
        expect(container.textContent).not.toContain("?run_id");
        expect(screen.getAllByText("—")).toHaveLength(3);
        expect(container.querySelector("img")).toBeNull();

        rerender(<SurfaceRenderer node={node} designMode />);
        expect(screen.getAllByText("Waiting for step output — start a run or open with ?run_id=…").length).toBeGreaterThan(0);
    });

    it("never renders a javascript: link", () => {
        render(<SurfaceRenderer node={{ id: "l", kind: "Link", props: { label: "Bad", href: "java\nscript:alert(1)" } }} />);
        expect(screen.getByRole("link", { name: "Bad" }).getAttribute("href")).toBe("#");
    });
});

describe("table rows (ported from the Console's SurfaceRenderer.table.test)", () => {
    it("picks a clicked row when people can pick a row", () => {
        const onDraftChange = vi.fn();
        const { rerender } = render(<SurfaceRenderer node={ordersTable({}, { selectable: true })} draft={{}} onDraftChange={onDraftChange} />);
        expect(screen.getByRole("grid", { name: "Orders" })).toBeTruthy();
        fireEvent.click(rowWith("Grace"));
        expect(onDraftChange).toHaveBeenCalledWith("orders", { id: 2, customer: "Grace" });

        rerender(<SurfaceRenderer node={ordersTable({}, { selectable: true })} draft={{ orders: { id: 2, customer: "Grace" } }} onDraftChange={onDraftChange} />);
        expect(rowWith("Grace").getAttribute("aria-selected")).toBe("true");
        expect(rowWith("Ada").getAttribute("aria-selected")).toBe("false");
    });

    it("picks with the keyboard", () => {
        const onDraftChange = vi.fn();
        render(<SurfaceRenderer node={ordersTable({}, { selectable: true })} draft={{}} onDraftChange={onDraftChange} />);
        const row = rowWith("Ada");
        expect(row.tabIndex).toBe(0);
        fireEvent.keyDown(row, { key: "Enter" });
        expect(onDraftChange).toHaveBeenCalledWith("orders", { id: 1, customer: "Ada" });
    });

    it("runs the row-click steps with the clicked row", () => {
        const onDraftChange = vi.fn();
        const onEvent = vi.fn();
        const node = ordersTable({ events: { onRowClick: { steps: [{ type: "ui.refresh" }] } } });
        render(<SurfaceRenderer node={node} draft={{}} onDraftChange={onDraftChange} onEvent={onEvent} />);
        fireEvent.click(rowWith("Ada"));
        expect(onDraftChange).toHaveBeenCalledWith("orders", { id: 1, customer: "Ada" });
        expect(onEvent).toHaveBeenCalledWith(node, "onRowClick", { orders: { id: 1, customer: "Ada" } });
    });

    it("keeps the row handle in the picked value, never shows it, and keeps the pick when the row is signed again", () => {
        const onDraftChange = vi.fn();
        const signed = (handle: string) =>
            ordersTable(
                {},
                {
                    selectable: true,
                    columns: [
                        { key: "id", label: "Order ID" },
                        { key: "__row_handle", label: "Handle" },
                    ],
                    rows: [{ id: 1, customer: "Ada", __row_handle: handle }],
                },
            );
        const { rerender } = render(<SurfaceRenderer node={signed("h1")} draft={{}} onDraftChange={onDraftChange} />);
        expect(screen.queryByText("Handle")).toBeNull();
        expect(screen.queryByText("h1")).toBeNull();
        fireEvent.click(screen.getByText("1").closest("tr")!);
        expect(onDraftChange).toHaveBeenCalledWith("orders", { id: 1, customer: "Ada", __row_handle: "h1" });

        rerender(<SurfaceRenderer node={signed("h2")} draft={{ orders: { id: 1, customer: "Ada", __row_handle: "h1" } }} onDraftChange={onDraftChange} />);
        expect(screen.getByText("1").closest("tr")!.getAttribute("aria-selected")).toBe("true");
    });

    it("leaves rows alone when picking is off, in design mode, or while the screen is read-only", () => {
        const onDraftChange = vi.fn();
        const { rerender } = render(<SurfaceRenderer node={ordersTable()} draft={{}} onDraftChange={onDraftChange} />);
        expect(screen.queryByRole("grid")).toBeNull();
        fireEvent.click(rowWith("Ada"));

        rerender(<SurfaceRenderer node={ordersTable({}, { selectable: true })} designMode draft={{}} onDraftChange={onDraftChange} />);
        fireEvent.click(rowWith("Ada"));

        rerender(<SurfaceRenderer node={ordersTable({}, { selectable: true })} interactionMode="read_only" draft={{}} onDraftChange={onDraftChange} />);
        fireEvent.click(rowWith("Ada"));
        expect(rowWith("Ada").getAttribute("aria-disabled")).toBe("true");
        expect(onDraftChange).not.toHaveBeenCalled();
    });
});

describe("component registry", () => {
    it("replaces a built-in primitive and keeps the event model", () => {
        const onEvent = vi.fn();
        const onDraftChange = vi.fn();
        const FancyButton = ({ props, emit, setValue, busy }: PrimitiveProps) => (
            <button type="button" data-fancy="" disabled={busy} onClick={() => (setValue("pressed"), emit("onClick"))}>
                ★ {String(props.label)}
            </button>
        );
        const node: SurfaceComponentNode = { id: "btn", kind: "Button", props: { label: "Go" }, events: { onClick: { steps: [{ type: "ui.refresh" }] } } };
        render(<SurfaceRenderer node={node} onEvent={onEvent} onDraftChange={onDraftChange} components={{ Button: FancyButton }} />);
        fireEvent.click(screen.getByRole("button", { name: "★ Go" }));
        expect(onDraftChange).toHaveBeenCalledWith("btn", "pressed");
        expect(onEvent).toHaveBeenCalledWith(node, "onClick", undefined);
    });

    it("adds a new kind, renders its children and can fall back to the default", () => {
        const Rating = ({ props, value, setValue }: PrimitiveProps) => (
            <div role="radiogroup" aria-label={String(props.label)}>
                {[1, 2, 3].map((n) => (
                    <button key={n} type="button" aria-pressed={value === n} onClick={() => setValue(n)}>
                        {n}
                    </button>
                ))}
            </div>
        );
        const Bordered = ({ children }: PrimitiveProps) => <div data-testid="bordered">{children}</div>;
        const Wrapped = ({ renderDefault }: PrimitiveProps) => <div data-testid="wrapped">{renderDefault()}</div>;
        const onDraftChange = vi.fn();
        const root = stack([
            { id: "rate", kind: "Rating", props: { label: "Stars" } },
            { id: "box", kind: "Box", children: [{ id: "inner", kind: "Text", props: { content: "Inside box" } }] },
            { id: "tag", kind: "Badge", props: { label: "New" } },
        ]);
        render(<SurfaceRenderer node={root} draft={{ rate: 2 }} onDraftChange={onDraftChange} components={{ Rating, Box: Bordered, Badge: Wrapped }} />);
        const group = screen.getByRole("radiogroup", { name: "Stars" });
        expect(within(group).getByRole("button", { name: "2" }).getAttribute("aria-pressed")).toBe("true");
        fireEvent.click(within(group).getByRole("button", { name: "3" }));
        expect(onDraftChange).toHaveBeenCalledWith("rate", 3);
        expect(within(screen.getByTestId("bordered")).getByText("Inside box")).toBeTruthy();
        expect(within(screen.getByTestId("wrapped")).getByText("New")).toBeTruthy();
    });
});

describe("styling hooks", () => {
    it("tags built-ins with their kind and id, and named parts", () => {
        const { container } = render(
            <SurfaceRenderer
                node={stack([{ id: "tf", kind: "TextField", props: { label: "Name", editable: true } }, ordersTable({}, { selectable: true })])}
                fieldErrors={{ tf: "Fill this in" }}
            />,
        );
        expect(container.querySelector('[data-ar-kind="Stack"][data-ar-id="page_root"]')).toBeTruthy();
        expect(container.querySelector('[data-ar-kind="TextField"][data-ar-id="tf"]')?.querySelector('[data-ar-part="label"]')?.textContent).toBe("Name");
        expect(container.querySelector('[data-ar-part="error"]')?.textContent).toBe("Fill this in");
        expect(container.querySelectorAll('[data-ar-kind="Table"] [data-ar-part="header-cell"]')).toHaveLength(2);
        expect(container.querySelectorAll('[data-ar-part="row"]')).toHaveLength(2);
        expect(container.querySelectorAll('[data-ar-part="cell"]')).toHaveLength(4);
    });

    it("wraps custom primitives as host-styled, and built-ins drawn inside them as built-ins again", () => {
        const Panel = ({ children }: PrimitiveProps) => <section data-testid="panel">{children}</section>;
        const Fancy = ({ renderDefault }: PrimitiveProps) => <div data-testid="fancy">{renderDefault()}</div>;
        const { container } = render(
            <SurfaceRenderer
                node={stack([{ id: "panel", kind: "Panel", children: [{ id: "inner", kind: "Text", props: { content: "Inside" } }] }, { id: "tag", kind: "Badge", props: { label: "New" } }])}
                components={{ Panel, Badge: Fancy }}
            />,
        );
        const panel = container.querySelector('[data-ar-custom="Panel"][data-ar-id="panel"]') as HTMLElement;
        expect(panel.style.display).toBe("contents");
        expect(panel.querySelector('[data-ar-builtin] [data-ar-kind="Text"]')?.textContent).toBe("Inside");
        expect(container.querySelector('[data-ar-custom="Badge"] [data-ar-builtin] [data-ar-kind="Badge"]')?.textContent).toBe("New");
    });
});

describe("scoped root", () => {
    it("renders Select menus inside the app root, not in <body>", async () => {
        const node = stack([
            {
                id: "size",
                kind: "Select",
                props: { label: "Size", editable: true, options: [{ value: "s", label: "Small" }, { value: "l", label: "Large" }] },
            },
        ]);
        const onDraftChange = vi.fn();
        const { container } = render(
            <AppRoot>
                <SurfaceRenderer node={node} draft={{}} onDraftChange={onDraftChange} />
            </AppRoot>,
        );
        const root = container.querySelector(".ar-app") as HTMLElement;
        expect(root).toBeTruthy();
        const trigger = screen.getByRole("combobox");
        fireEvent.pointerDown(trigger, { button: 0, ctrlKey: false, pointerType: "mouse" });
        const option = await screen.findByRole("option", { name: "Large" });
        expect(root.contains(option)).toBe(true);
        expect(option.closest("[data-ar-portal]")).toBeTruthy();
        fireEvent.click(option);
        expect(onDraftChange).toHaveBeenCalledWith("size", "l");
    });

    it("puts theme overrides and the colour scheme on the root", () => {
        const { container } = render(<AppRoot theme={{ primary: "262 83% 58%", radius: "0.75rem", fontFamily: "Inter, sans-serif" }} colorScheme="dark" />);
        const root = container.querySelector(".ar-app") as HTMLElement;
        expect(root.getAttribute("data-ar-theme")).toBe("dark");
        expect(root.style.getPropertyValue("--ar-primary")).toBe("262 83% 58%");
        expect(root.style.getPropertyValue("--ar-radius")).toBe("0.75rem");
        expect(root.style.getPropertyValue("--ar-font-family")).toBe("Inter, sans-serif");
    });
});
