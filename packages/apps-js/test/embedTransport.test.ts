import { describe, expect, it } from "vitest";
import { EmbedError, NetworkError, SecretKeyError, ValidationError, createClient, createEmbedTransport, parseRetryAfter } from "../src";
import { fakeFetch, jsonResponse, noSleep } from "./helpers";

const KEY = "ar_pk_test_123";
const tree = { id: "page_root", kind: "Stack", children: [] };
const renderOk = () => jsonResponse(200, { tree, mode: "browse", interaction: { mode: "read_only" } });
const make = (fetch: typeof globalThis.fetch, extra: Record<string, unknown> = {}) =>
    createEmbedTransport({ publishableKey: KEY, fetch, sleep: noSleep, ...extra });

async function caught(promise: Promise<unknown>): Promise<unknown> {
    try {
        await promise;
    } catch (err) {
        return err;
    }
    throw new Error("expected a rejection");
}

describe("embed transport: request shape", () => {
    it("loads the app from GET /v1/embed/apps/{id} with the key header and no Authorization", async () => {
        const { fetch, calls } = fakeFetch(
            jsonResponse(200, {
                app_id: "app 1",
                name: "Menu",
                default_view_id: "home",
                views: [
                    { view_id: "home", name: "Home" },
                    { view_id: "faq", name: "FAQ" },
                ],
            }),
        );
        const app = await make(fetch).getApp!({ appId: "app 1" });

        expect(calls).toHaveLength(1);
        expect(calls[0].url).toBe("https://api.agentruntime.io/v1/embed/apps/app%201");
        expect(calls[0].init.method).toBe("GET");
        expect(calls[0].init.credentials).toBe("omit");
        expect(calls[0].headers["X-AgentRuntime-Key"]).toBe(KEY);
        expect(Object.keys(calls[0].headers).map((h) => h.toLowerCase())).not.toContain("authorization");
        expect(calls[0].headers["Content-Type"]).toBeUndefined();
        expect(app).toEqual({
            id: "app 1",
            name: "Menu",
            defaultViewId: "home",
            navigation: [
                { label: "Home", view_id: "home" },
                { label: "FAQ", view_id: "faq" },
            ],
        });
    });

    it("maps a null default view to undefined", async () => {
        const { fetch } = fakeFetch(jsonResponse(200, { app_id: "a", name: "A", default_view_id: null, views: [] }));
        expect((await make(fetch).getApp!({ appId: "a" })).defaultViewId).toBeUndefined();
    });

    it("renders with POST /v1/embed/render and {app_id, view_id, inputs}", async () => {
        const { fetch, calls } = fakeFetch(renderOk());
        const result = await make(fetch, { baseUrl: "https://api.example.test/" }).render({
            appId: "a1",
            viewId: "v1",
            inputs: { name: "Ann", n: 2, ok: true },
        });

        expect(result.interaction.mode).toBe("read_only");
        expect(calls[0].url).toBe("https://api.example.test/v1/embed/render");
        expect(calls[0].init.method).toBe("POST");
        expect(calls[0].init.credentials).toBe("omit");
        expect(calls[0].headers).toMatchObject({ "X-AgentRuntime-Key": KEY, "Content-Type": "application/json" });
        expect(calls[0].headers.Authorization).toBeUndefined();
        expect(calls[0].body).toEqual({ app_id: "a1", view_id: "v1", inputs: { name: "Ann", n: 2, ok: true } });
    });

    it("sends empty inputs when none are given", async () => {
        const { fetch, calls } = fakeFetch(renderOk());
        await make(fetch).render({ appId: "a1", viewId: "v1" });
        expect(calls[0].body).toEqual({ app_id: "a1", view_id: "v1", inputs: {} });
    });

    it("works through createClient({ transport: 'embed' }) without a baseUrl", async () => {
        const { fetch, calls } = fakeFetch(renderOk());
        const client = createClient({ transport: "embed", publishableKey: KEY, fetch });
        await client.render({ appId: "a", viewId: "v" });
        expect(calls[0].url).toBe("https://api.agentruntime.io/v1/embed/render");
    });
});

describe("embed transport: keys", () => {
    it("refuses a secret key", () => {
        expect(() => createEmbedTransport({ publishableKey: "pat_secret" })).toThrow(SecretKeyError);
    });
    it("refuses a key that isn't ar_pk_", () => {
        expect(() => createEmbedTransport({ publishableKey: "sk_live_x" })).toThrow(ValidationError);
    });
    it("needs a key", () => {
        expect(() => createEmbedTransport({ publishableKey: "" })).toThrow(/publishableKey is required/);
    });
});

describe("embed transport: typed errors", () => {
    const cases: [number, string][] = [
        [401, "invalid_key"],
        [403, "origin_not_allowed"],
        [404, "not_found"],
        [400, "bad_input"],
        [503, "unavailable"],
    ];
    for (const [status, code] of cases) {
        it(`${status} ${code}`, async () => {
            const answer = () => jsonResponse(status, { error: code, message: "msg here" });
            const { fetch } = fakeFetch(answer(), answer(), answer());
            const err = (await caught(make(fetch).render({ appId: "a", viewId: "v" }))) as EmbedError;
            expect(err).toBeInstanceOf(EmbedError);
            expect(err.code).toBe(code);
            expect(err.status).toBe(status);
            expect(err.message).toBe("msg here");
        });
    }

    it("falls back to the status when the body names nothing", async () => {
        const { fetch } = fakeFetch(jsonResponse(403, undefined));
        expect(((await caught(make(fetch).getApp!({ appId: "a" }))) as EmbedError).code).toBe("origin_not_allowed");
    });

    it("keeps an unrecognised client error as unknown", async () => {
        const { fetch } = fakeFetch(jsonResponse(418, { error: "teapot" }));
        expect(((await caught(make(fetch).getApp!({ appId: "a" }))) as EmbedError).code).toBe("unknown");
    });

    it("a 500 is unavailable", async () => {
        const { fetch } = fakeFetch(jsonResponse(500, { error: "boom" }));
        expect(((await caught(make(fetch).getApp!({ appId: "a" }))) as EmbedError).code).toBe("unavailable");
    });

    it("429 carries retryAfterSeconds from Retry-After", async () => {
        const { fetch } = fakeFetch(jsonResponse(429, { error: "rate_limited", message: "slow down" }, { "Retry-After": "30" }));
        const err = (await caught(make(fetch).render({ appId: "a", viewId: "v" }))) as EmbedError;
        expect(err.code).toBe("rate_limited");
        expect(err.retryAfterSeconds).toBe(30);
    });

    it("429 without Retry-After has no retryAfterSeconds", async () => {
        const answer = () => jsonResponse(429, { error: "rate_limited" });
        const { fetch } = fakeFetch(answer(), answer(), answer());
        const err = (await caught(make(fetch).render({ appId: "a", viewId: "v" }))) as EmbedError;
        expect(err.code).toBe("rate_limited");
        expect(err.retryAfterSeconds).toBeUndefined();
    });

    it("network failures stay NetworkError and say a browser may have blocked a refusal", async () => {
        const { fetch } = fakeFetch(new TypeError("offline"), new TypeError("offline"), new TypeError("offline"));
        const err = (await caught(make(fetch).getApp!({ appId: "a" }))) as NetworkError;
        expect(err).toBeInstanceOf(NetworkError);
        expect(err.code).toBe("network_error");
        expect(err.message).toMatch(/allowed sites/);
        expect(err.message).toMatch(/embedding is off/);
        expect((err as { cause?: unknown }).cause).toBeInstanceOf(NetworkError);
    });
});

describe("embed transport: retries", () => {
    it("parses Retry-After as seconds and as a date", () => {
        expect(parseRetryAfter("7")).toBe(7000);
        expect(parseRetryAfter("Wed, 21 Oct 2026 07:28:10 GMT", Date.parse("Wed, 21 Oct 2026 07:28:00 GMT"))).toBe(10_000);
        expect(parseRetryAfter("soon")).toBeUndefined();
    });

    it("retries a 429 with a short Retry-After and waits that long", async () => {
        const waits: number[] = [];
        const { fetch, calls } = fakeFetch(jsonResponse(429, { error: "rate_limited" }, { "Retry-After": "2" }), renderOk());
        const result = await make(fetch, { sleep: async (ms: number) => void waits.push(ms) }).render({ appId: "a", viewId: "v" });
        expect(result.mode).toBe("browse");
        expect(calls).toHaveLength(2);
        expect(waits).toEqual([2000]);
    });

    it("does not wait for a long Retry-After: fails at once with the hint", async () => {
        const { fetch, calls } = fakeFetch(jsonResponse(429, { error: "rate_limited" }, { "Retry-After": "60" }));
        const err = (await caught(make(fetch).render({ appId: "a", viewId: "v" }))) as EmbedError;
        expect(calls).toHaveLength(1);
        expect(err.retryAfterSeconds).toBe(60);
    });

    it("retries a 503 and then succeeds", async () => {
        const { fetch, calls } = fakeFetch(jsonResponse(503, { error: "unavailable" }), renderOk());
        await make(fetch).render({ appId: "a", viewId: "v" });
        expect(calls).toHaveLength(2);
    });

    for (const status of [400, 401, 403, 404]) {
        it(`never retries a ${status}`, async () => {
            const { fetch, calls } = fakeFetch(jsonResponse(status, { error: "x" }), renderOk());
            await caught(make(fetch).render({ appId: "a", viewId: "v" }));
            expect(calls).toHaveLength(1);
        });
    }
});

describe("embed transport: visitors can't act", () => {
    it("action rejects with a clear error and sends nothing", async () => {
        const { fetch, calls } = fakeFetch();
        const err = (await caught(
            make(fetch).action({ appId: "a", viewId: "v", componentId: "c", event: "onClick", step: { type: "ui.refresh" }, values: {} }),
        )) as EmbedError;
        expect(err).toBeInstanceOf(EmbedError);
        expect(err.code).toBe("not_available");
        expect(err.message).toMatch(/not available to visitors/i);
        expect(calls).toHaveLength(0);
    });

    it("subscribeRun refuses", () => {
        const { fetch } = fakeFetch();
        expect(() => make(fetch).subscribeRun!({ appId: "a", runId: "r", onEvent: () => {} })).toThrow(/not available to visitors/i);
    });
});
