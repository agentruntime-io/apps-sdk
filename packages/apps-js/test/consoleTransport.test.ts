import { describe, expect, it, vi } from "vitest";
import {
    AuthenticationError,
    NetworkError,
    PermissionError,
    RateLimitError,
    ServerError,
    ValidationError,
    createClient,
    createConsoleTransport,
    retryDelay,
    type SurfaceStep,
} from "../src";
import { fakeFetch, fakeJwt, jsonResponse, noSleep } from "./helpers";

const BASE = "https://api.example.test/";
const tree = { id: "page_root", kind: "Stack", children: [] };
const renderOk = () => jsonResponse(200, { mode: "start", interaction: { mode: "editable" }, tree });

describe("console transport: requests", () => {
    it("renders with today's request shape, bearer token and workspace headers", async () => {
        const { fetch, calls } = fakeFetch(renderOk());
        const client = createClient({ baseUrl: BASE, getToken: () => "tok_1", tenantId: "t_1", projectId: "p_1", fetch });

        const result = await client.render({ appId: "app_1", viewId: "orders", context: { runId: "run_9", workflowRef: "wf_1" } });

        expect(result.tree).toEqual(tree);
        expect(calls).toHaveLength(1);
        expect(calls[0].url).toBe("https://api.example.test/v1/surfaces/render");
        expect(calls[0].init.method).toBe("POST");
        expect(calls[0].init.credentials).toBe("omit");
        expect(calls[0].headers).toMatchObject({
            Authorization: "Bearer tok_1",
            "X-Tenant-Id": "t_1",
            "X-Project-Id": "p_1",
            "Content-Type": "application/json",
        });
        expect(calls[0].body).toEqual({
            app_instance_id: "app_1",
            view_id: "orders",
            host: "standalone",
            context: { run_id: "run_9", workflow_ref: "wf_1" },
        });
    });

    it("sends actions as the step plus the screen's values", async () => {
        const { fetch, calls } = fakeFetch(jsonResponse(200, { run_id: "run_2", status: "running" }));
        const transport = createConsoleTransport({ baseUrl: BASE, getToken: () => "tok_1", host: "standalone", fetch });
        const step: SurfaceStep = { type: "workflow.run", workflow_ref: "wf_1", params: { order_id: 42 } };

        const result = await transport.action({
            appId: "app_1",
            viewId: "orders",
            componentId: "btnRefund",
            event: "onClick",
            step,
            values: { orders: { id: 42 }, txtNote: "hi" },
        });

        expect(result.run_id).toBe("run_2");
        expect(calls[0].url).toBe("https://api.example.test/v1/surfaces/action");
        expect(calls[0].body).toEqual({
            app_instance_id: "app_1",
            view_id: "orders",
            component_id: "btnRefund",
            event: "onClick",
            action: step,
            context: {},
            draft: { orders: { id: 42 }, txtNote: "hi" },
            host: "standalone",
        });
    });

    it("omits headers it has no value for and sends no token without getToken", async () => {
        const { fetch, calls } = fakeFetch(renderOk());
        await createClient({ baseUrl: BASE, fetch }).render({ appId: "a", viewId: "v" });
        expect(calls[0].headers.Authorization).toBeUndefined();
        expect(calls[0].headers["X-Tenant-Id"]).toBeUndefined();
    });

    it("loads app details from the shared version", async () => {
        const { fetch, calls } = fakeFetch(
            jsonResponse(200, {
                id: "app_1",
                name: "Orders",
                default_view_id: "list",
                release_version: 3,
                manifest: { navigation: [{ label: "List", view_id: "list" }, { view_id: "detail" }, { label: "broken" }] },
            }),
        );
        const app = await createClient({ baseUrl: BASE, fetch }).getApp({ appId: "app_1" });
        expect(calls[0].url).toBe("https://api.example.test/v1/surfaces/apps/app_1?version=shared");
        expect(calls[0].init.method).toBe("GET");
        expect(app).toEqual({
            id: "app_1",
            name: "Orders",
            description: undefined,
            defaultViewId: "list",
            releaseVersion: 3,
            navigation: [
                { label: "List", view_id: "list" },
                { label: "detail", view_id: "detail" },
            ],
        });
    });

    it("checks ids before sending anything", async () => {
        const { fetch, calls } = fakeFetch();
        await expect(createClient({ baseUrl: BASE, fetch }).render({ appId: "", viewId: "v" })).rejects.toBeInstanceOf(ValidationError);
        expect(calls).toHaveLength(0);
    });
});

describe("console transport: tokens", () => {
    it("gets a fresh token and retries once after a 401", async () => {
        const getToken = vi.fn().mockResolvedValueOnce("expired").mockResolvedValueOnce("fresh");
        const { fetch, calls } = fakeFetch(jsonResponse(401, { error: "unauthorized" }), renderOk());
        await createClient({ baseUrl: BASE, getToken, fetch }).render({ appId: "a", viewId: "v" });
        expect(calls.map((c) => c.headers.Authorization)).toEqual(["Bearer expired", "Bearer fresh"]);
    });

    it("retries an action after a 401 too, since nothing ran", async () => {
        const getToken = vi.fn().mockResolvedValueOnce("expired").mockResolvedValueOnce("fresh");
        const { fetch, calls } = fakeFetch(jsonResponse(401, { error: "unauthorized" }), jsonResponse(200, { ok: true }));
        await createClient({ baseUrl: BASE, getToken, fetch }).action({
            appId: "a",
            viewId: "v",
            componentId: "b",
            event: "onClick",
            step: { type: "workflow.cancel", workflow_ref: "wf" },
            values: {},
        });
        expect(calls).toHaveLength(2);
    });

    it("gives up with AuthenticationError when the fresh token is refused too", async () => {
        const { fetch, calls } = fakeFetch(jsonResponse(401, { error: "unauthorized" }), jsonResponse(401, { error: "unauthorized" }));
        const err = await createClient({ baseUrl: BASE, getToken: () => "tok", fetch })
            .render({ appId: "a", viewId: "v" })
            .catch((e) => e);
        expect(err).toBeInstanceOf(AuthenticationError);
        expect(err.status).toBe(401);
        expect(calls).toHaveLength(2);
    });

    it("refreshes a JWT shortly before it expires, between requests", async () => {
        vi.useFakeTimers({ toFake: ["Date"] });
        try {
            const start = Date.parse("2026-10-27T10:00:00Z");
            vi.setSystemTime(start);
            const first = fakeJwt({ exp: start / 1000 + 900 });
            const second = fakeJwt({ exp: start / 1000 + 1800 });
            const getToken = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
            const { fetch, calls } = fakeFetch(renderOk(), renderOk(), renderOk());
            const client = createClient({ baseUrl: BASE, getToken, fetch });

            await client.render({ appId: "a", viewId: "v" });
            vi.setSystemTime(start + 600_000);
            await client.render({ appId: "a", viewId: "v" });
            vi.setSystemTime(start + 841_000); // 59 s left: inside the 60 s margin
            await client.render({ appId: "a", viewId: "v" });

            expect(calls.map((c) => c.headers.Authorization)).toEqual([`Bearer ${first}`, `Bearer ${first}`, `Bearer ${second}`]);
            expect(getToken).toHaveBeenCalledTimes(2);
        } finally {
            vi.useRealTimers();
        }
    });
});

describe("console transport: retries", () => {
    it("retries reads on 502, 503 and 504", async () => {
        const { fetch, calls } = fakeFetch(jsonResponse(502, {}), jsonResponse(503, {}), renderOk());
        const result = await createClient({ baseUrl: BASE, fetch, sleep: noSleep }).render({ appId: "a", viewId: "v" });
        expect(result.mode).toBe("start");
        expect(calls).toHaveLength(3);
    });

    it("stops after the configured retries with a ServerError", async () => {
        const { fetch, calls } = fakeFetch(jsonResponse(504, {}), jsonResponse(504, {}), jsonResponse(504, { error: "gateway_timeout" }));
        const err = await createClient({ baseUrl: BASE, fetch, sleep: noSleep, retry: { retries: 2 } })
            .render({ appId: "a", viewId: "v" })
            .catch((e) => e);
        expect(err).toBeInstanceOf(ServerError);
        expect(err.status).toBe(504);
        expect(err.code).toBe("gateway_timeout");
        expect(calls).toHaveLength(3);
    });

    it("retries reads after a network error", async () => {
        const { fetch, calls } = fakeFetch(new TypeError("Failed to fetch"), renderOk());
        await createClient({ baseUrl: BASE, fetch, sleep: noSleep }).render({ appId: "a", viewId: "v" });
        expect(calls).toHaveLength(2);
    });

    it("retries an action on 503 only: a 502 may come after the run started", async () => {
        const step: SurfaceStep = { type: "workflow.run", workflow_ref: "wf" };
        const action = { appId: "a", viewId: "v", componentId: "b", event: "onClick", step, values: {} };

        const ok = fakeFetch(jsonResponse(503, {}), jsonResponse(200, { run_id: "r1" }));
        expect((await createClient({ baseUrl: BASE, fetch: ok.fetch, sleep: noSleep }).action(action)).run_id).toBe("r1");
        expect(ok.calls).toHaveLength(2);

        const bad = fakeFetch(jsonResponse(502, { error: "action_failed", message: "workflow service timed out" }));
        const err = await createClient({ baseUrl: BASE, fetch: bad.fetch, sleep: noSleep }).action(action).catch((e) => e);
        expect(err).toBeInstanceOf(ServerError);
        expect(err.message).toBe("workflow service timed out");
        expect(bad.calls).toHaveLength(1);

        const offline = fakeFetch(new TypeError("Failed to fetch"));
        await expect(createClient({ baseUrl: BASE, fetch: offline.fetch, sleep: noSleep }).action(action)).rejects.toBeInstanceOf(NetworkError);
        expect(offline.calls).toHaveLength(1);
    });

    it("waits as long as Retry-After asks, up to the cap", async () => {
        const sleep = vi.fn(noSleep);
        const { fetch } = fakeFetch(jsonResponse(503, {}, { "Retry-After": "2" }), renderOk());
        await createClient({ baseUrl: BASE, fetch, sleep }).render({ appId: "a", viewId: "v" });
        expect(sleep).toHaveBeenCalledWith(2000);
        expect(retryDelay(0, { maxDelayMs: 1000 }, 2000)).toBe(1000);
    });

    it("backs off exponentially with jitter", () => {
        expect(retryDelay(0, { baseDelayMs: 100 }, undefined, () => 0)).toBe(50);
        expect(retryDelay(0, { baseDelayMs: 100 }, undefined, () => 1)).toBe(100);
        expect(retryDelay(3, { baseDelayMs: 100 }, undefined, () => 1)).toBe(800);
        expect(retryDelay(10, { baseDelayMs: 100, maxDelayMs: 2000 }, undefined, () => 1)).toBe(2000);
    });

    it("times out a request that never answers", async () => {
        const hang = (call: { init: RequestInit }) =>
            new Promise<Response>((_, reject) => call.init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError"))));
        const { fetch } = fakeFetch(hang);
        const err = await createClient({ baseUrl: BASE, fetch, timeoutMs: 20, retry: { retries: 0 } })
            .render({ appId: "a", viewId: "v" })
            .catch((e) => e);
        expect(err).toBeInstanceOf(NetworkError);
        expect(err.code).toBe("timeout");
    });

    it("doesn't retry when the caller cancels", async () => {
        const controller = new AbortController();
        let started!: () => void;
        const inFlight = new Promise<void>((resolve) => (started = resolve));
        const hang = (call: { init: RequestInit }) =>
            new Promise<Response>((_, reject) => {
                call.init.signal?.addEventListener("abort", () => reject(new DOMException("aborted", "AbortError")));
                started();
            });
        const { fetch, calls } = fakeFetch(hang);
        const pending = createClient({ baseUrl: BASE, fetch, sleep: noSleep }).render({ appId: "a", viewId: "v", signal: controller.signal });
        await inFlight;
        controller.abort();
        const err = await pending.catch((e) => e);
        expect(err).toBeInstanceOf(NetworkError);
        expect(err.code).toBe("aborted");
        expect(calls).toHaveLength(1);
    });
});

describe("typed errors", () => {
    it("maps the API's error bodies", async () => {
        const answers = [
            jsonResponse(403, { error: "action_not_defined", message: "this action isn't part of the app" }),
            jsonResponse(400, { error: "invalid request body" }),
            jsonResponse(429, { error: "rate_limited" }, { "Retry-After": "5" }),
            jsonResponse(404, { error: "not found" }),
        ];
        const { fetch } = fakeFetch(...answers);
        const client = createClient({ baseUrl: BASE, fetch, sleep: noSleep });
        const call = () => client.render({ appId: "a", viewId: "v" }).catch((e) => e);

        const forbidden = await call();
        expect(forbidden).toBeInstanceOf(PermissionError);
        expect(forbidden.code).toBe("action_not_defined");
        expect(forbidden.message).toBe("this action isn't part of the app");

        const invalid = await call();
        expect(invalid).toBeInstanceOf(ValidationError);
        expect(invalid.message).toBe("invalid request body");
        expect(invalid.code).toBeUndefined();

        const limited = await call();
        expect(limited).toBeInstanceOf(RateLimitError);
        expect(limited.retryAfterMs).toBe(5000);

        expect((await call()).status).toBe(404);
    });
});
