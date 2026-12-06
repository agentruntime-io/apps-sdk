import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
    AgentRuntimeApp,
    EmbedError,
    NetworkError,
    withoutEvents,
    type AppInfo,
    type RenderParams,
    type RenderResponse,
    type SurfaceComponentNode,
    type Transport,
} from "../src";
import { ordersTable, stack } from "./fixtures";

const KEY = "ar_pk_test_123";

const readOnly = (tree: SurfaceComponentNode): RenderResponse => ({ tree, mode: "browse", interaction: { mode: "read_only" } });
const appInfo = (extra: Partial<AppInfo> = {}): AppInfo => ({
    id: "app_1",
    name: "Menu",
    defaultViewId: "home",
    navigation: [
        { label: "Home", view_id: "home" },
        { label: "FAQ", view_id: "faq" },
    ],
    ...extra,
});

const homeTree = stack([
    { id: "greeting", kind: "Label", props: { text: "Welcome, visitor" } },
    ordersTable({ events: { onRowClick: { steps: [{ type: "workflow.run", workflow_ref: "wf_x" }] } } }, { selectable: true }),
    { id: "btnGo", kind: "Button", props: { label: "Go" }, events: { onClick: { steps: [{ type: "workflow.run", workflow_ref: "wf_x" }] } } },
    { id: "btnNoEvents", kind: "Button", props: { label: "Plain" } },
    { id: "txt", kind: "TextField", props: { label: "Name", editable: true } },
]);

function fakeTransport(options: { app?: AppInfo | Error; render?: (params: RenderParams) => RenderResponse | Error | Promise<RenderResponse> } = {}) {
    const calls = { getApp: [] as string[], render: [] as RenderParams[], action: 0 };
    const transport: Transport = {
        kind: "embed",
        async getApp({ appId }) {
            calls.getApp.push(appId);
            const app = options.app ?? appInfo();
            if (app instanceof Error) throw app;
            return app;
        },
        async render(params) {
            calls.render.push(params);
            const result = await (options.render ?? (() => readOnly(homeTree)))(params);
            if (result instanceof Error) throw result;
            return result;
        },
        async action() {
            calls.action++;
            return {};
        },
    };
    return { transport, calls };
}

afterEach(() => vi.unstubAllGlobals());

describe("EmbeddedApp: loading", () => {
    it("uses the app's default view and renders the returned tree", async () => {
        const { transport, calls } = fakeTransport();
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" transport={transport} />);

        expect(await screen.findByText("Welcome, visitor")).toBeTruthy();
        expect(calls.getApp).toEqual(["app_1"]);
        expect(calls.render).toHaveLength(1);
        expect(calls.render[0]).toMatchObject({ appId: "app_1", viewId: "home", inputs: {} });
    });

    it("uses the prop view without asking the app", async () => {
        const { transport, calls } = fakeTransport();
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="faq" transport={transport} />);
        await screen.findByText("Welcome, visitor");
        expect(calls.getApp).toEqual([]);
        expect(calls.render[0].viewId).toBe("faq");
    });

    it("falls back to the first view when there is no default", async () => {
        const { transport, calls } = fakeTransport({ app: appInfo({ defaultViewId: undefined }) });
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" transport={transport} />);
        await screen.findByText("Welcome, visitor");
        expect(calls.render[0].viewId).toBe("home");
    });

    it("says so when the app has no screens for visitors", async () => {
        const { transport, calls } = fakeTransport({ app: appInfo({ defaultViewId: undefined, navigation: [] }) });
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" transport={transport} />);
        expect(await screen.findByText(/nothing to show yet/i)).toBeTruthy();
        expect(calls.render).toHaveLength(0);
    });

    it("sends the real request shape through the embed transport", async () => {
        const fetchMock = vi.fn(async (url: string, _init?: RequestInit) =>
            new Response(
                JSON.stringify(String(url).includes("/v1/embed/render") ? readOnly(homeTree) : { app_id: "app_1", name: "Menu", default_view_id: "home", views: [{ view_id: "home", name: "Home" }] }),
                { status: 200, headers: { "Content-Type": "application/json" } },
            ),
        );
        vi.stubGlobal("fetch", fetchMock);
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" baseUrl="https://api.example.test" inputs={{ q: "tea" }} />);
        await screen.findByText("Welcome, visitor");

        const urls = fetchMock.mock.calls.map((c) => String(c[0]));
        expect(urls).toEqual(["https://api.example.test/v1/embed/apps/app_1", "https://api.example.test/v1/embed/render"]);
        const init = fetchMock.mock.calls[1][1] as RequestInit;
        expect(init.credentials).toBe("omit");
        expect((init.headers as Record<string, string>)["X-AgentRuntime-Key"]).toBe(KEY);
        expect(JSON.parse(String(init.body))).toEqual({ app_id: "app_1", view_id: "home", inputs: { q: "tea" } });
    });
});

describe("EmbeddedApp: read-only", () => {
    it("disables everything that could act and sends no action", async () => {
        const { transport, calls } = fakeTransport();
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" transport={transport} />);
        await screen.findByText("Welcome, visitor");

        for (const name of ["Go", "Plain"]) {
            const button = screen.getByRole("button", { name }) as HTMLButtonElement;
            expect(button.disabled).toBe(true);
            fireEvent.click(button);
        }
        expect((screen.getByRole("textbox") as HTMLInputElement).disabled).toBe(true);
        fireEvent.click(screen.getByText("Ada"));
        expect(calls.action).toBe(0);
    });

    it("stays read-only even if the server says editable or leaves events in the tree", async () => {
        const { transport, calls } = fakeTransport({
            render: () => ({ tree: homeTree, mode: "browse", interaction: { mode: "editable" } }),
        });
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" transport={transport} />);
        await screen.findByText("Welcome, visitor");
        expect((screen.getByRole("button", { name: "Go" }) as HTMLButtonElement).disabled).toBe(true);
        expect((screen.getByRole("textbox") as HTMLInputElement).disabled).toBe(true);
        expect(calls.action).toBe(0);
    });

    it("withoutEvents removes events at every level", () => {
        const clean = withoutEvents(homeTree);
        const walk = (n: SurfaceComponentNode): boolean => !n.events && (n.children ?? []).every(walk);
        expect(walk(clean)).toBe(true);
        expect(clean.children).toHaveLength(homeTree.children!.length);
    });
});

describe("EmbeddedApp: error states", () => {
    const cases: [string, Error, RegExp][] = [
        ["invalid_key", new EmbedError("x", { code: "invalid_key", status: 401 }), /turned off, or its access key isn't valid/i],
        ["origin_not_allowed", new EmbedError("x", { code: "origin_not_allowed", status: 403 }), /isn't allowed to show this app/i],
        ["not_found", new EmbedError("x", { code: "not_found", status: 404 }), /isn't available to visitors/i],
        ["rate_limited", new EmbedError("x", { code: "rate_limited", status: 429, retryAfterSeconds: 12 }), /try again in 12 seconds/i],
        ["unavailable", new EmbedError("x", { code: "unavailable", status: 503 }), /can't be loaded right now/i],
        ["bad_input", new EmbedError("input q is too long", { code: "bad_input", status: 400 }), /input q is too long/i],
    ];
    for (const [code, error, text] of cases) {
        it(`shows a ${code} state`, async () => {
            const { transport } = fakeTransport({ render: () => error });
            const onError = vi.fn();
            render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" transport={transport} onError={onError} />);
            const alert = await screen.findByRole("alert");
            expect(alert.getAttribute("data-ar-error")).toBe(code);
            expect(alert.textContent).toMatch(text);
            expect(onError).toHaveBeenCalledWith(error);
        });
    }

    it("shows the error when the app itself can't be loaded", async () => {
        const { transport, calls } = fakeTransport({ app: new EmbedError("x", { code: "origin_not_allowed", status: 403 }) });
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" transport={transport} />);
        const alert = await screen.findByRole("alert");
        expect(alert.getAttribute("data-ar-error")).toBe("origin_not_allowed");
        expect(calls.render).toHaveLength(0);
        // Retrying can't fix a site list.
        expect(screen.queryByRole("button", { name: /try again/i })).toBeNull();
    });

    it("shows a timeout message", async () => {
        const { transport } = fakeTransport({ render: () => new NetworkError("No answer within 30000 ms", { code: "timeout" }) });
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" transport={transport} />);
        expect((await screen.findByRole("alert")).textContent).toMatch(/taking too long to load/i);
    });

    it("says what a failed request may be, and retries on request", async () => {
        let first = true;
        const { transport, calls } = fakeTransport({
            render: () => {
                if (first) {
                    first = false;
                    return new NetworkError("offline");
                }
                return readOnly(homeTree);
            },
        });
        render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" transport={transport} />);
        const text = (await screen.findByRole("alert")).textContent ?? "";
        expect(text).toMatch(/can't be shown right now/i);
        expect(text).toMatch(/may be turned off, or this site may not be allowed/i);
        // Never claims it's the visitor's connection.
        expect(text).not.toMatch(/couldn't reach/i);
        fireEvent.click(screen.getByRole("button", { name: /try again/i }));
        await screen.findByText("Welcome, visitor");
        expect(calls.render).toHaveLength(2);
        expect(calls.getApp).toHaveLength(0);
    });

    it("refuses a secret key without sending anything", async () => {
        const fetchMock = vi.fn();
        vi.stubGlobal("fetch", fetchMock);
        render(<AgentRuntimeApp publishableKey="pat_secret" appId="app_1" />);
        expect((await screen.findByRole("alert")).textContent).toMatch(/publishable key/i);
        expect(fetchMock).not.toHaveBeenCalled();
    });

    it("lets the host draw its own error", async () => {
        const { transport } = fakeTransport({ render: () => new EmbedError("x", { code: "unavailable", status: 503 }) });
        render(
            <AgentRuntimeApp
                publishableKey={KEY}
                appId="app_1"
                view="home"
                transport={transport}
                errorFallback={(error) => <p>custom: {(error as EmbedError).code}</p>}
            />,
        );
        expect(await screen.findByText("custom: unavailable")).toBeTruthy();
    });
});

describe("EmbeddedApp: inputs", () => {
    it("loads again, debounced, when inputs change, keeping the screen up meanwhile", async () => {
        const { transport, calls } = fakeTransport({
            render: ({ inputs }) => readOnly(stack([{ id: "l", kind: "Label", props: { text: `Hello ${String(inputs?.name ?? "nobody")}` } }])),
        });
        const { rerender } = render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" inputs={{ name: "A" }} inputsDebounceMs={40} transport={transport} />);
        await screen.findByText("Hello A");
        expect(calls.render).toHaveLength(1);

        // Typing quickly: three changes, one request.
        for (const name of ["Al", "Ali", "Alice"]) {
            rerender(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" inputs={{ name }} inputsDebounceMs={40} transport={transport} />);
        }
        expect(calls.render).toHaveLength(1);
        // The old screen is still there while waiting; no loading skeleton.
        expect(screen.getByText("Hello A")).toBeTruthy();
        expect(document.querySelector('[data-ar-part="loading"]')).toBeNull();

        await screen.findByText("Hello Alice");
        expect(calls.render).toHaveLength(2);
        expect(calls.render[1].inputs).toEqual({ name: "Alice" });
    });

    it("does not load again for an equal inputs object", async () => {
        const { transport, calls } = fakeTransport();
        const { rerender } = render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" inputs={{ a: 1, b: "x" }} inputsDebounceMs={0} transport={transport} />);
        await screen.findByText("Welcome, visitor");
        rerender(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" inputs={{ b: "x", a: 1 }} inputsDebounceMs={0} transport={transport} />);
        await act(async () => {
            await new Promise((r) => setTimeout(r, 30));
        });
        expect(calls.render).toHaveLength(1);
    });

    it("keeps the old screen and says so when a refresh fails", async () => {
        let n = 0;
        const { transport } = fakeTransport({
            render: () => (++n === 1 ? readOnly(homeTree) : new EmbedError("x", { code: "rate_limited", status: 429, retryAfterSeconds: 3 })),
        });
        const { rerender } = render(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" inputs={{ q: "a" }} inputsDebounceMs={0} transport={transport} />);
        await screen.findByText("Welcome, visitor");
        rerender(<AgentRuntimeApp publishableKey={KEY} appId="app_1" view="home" inputs={{ q: "b" }} inputsDebounceMs={0} transport={transport} />);
        await waitFor(() => expect(screen.getByRole("alert").textContent).toMatch(/try again in 3 seconds/i));
        expect(screen.getByText("Welcome, visitor")).toBeTruthy();
    });
});
