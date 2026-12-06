import { AgentRuntimeError, EmbedError, NetworkError, SecretKeyError, ValidationError, type EmbedErrorCode } from "./errors";
import { HttpEngine, type RetryOptions } from "./http";
import { TokenManager, isSecretKey } from "./tokens";
import type { Transport } from "./transport";
import type { AppInfo, RenderParams, RenderResponse } from "./types";

export const DEFAULT_EMBED_BASE_URL = "https://api.agentruntime.io";

export type EmbedTransportOptions = {
    /** The app's publishable key, `ar_pk_…`. Safe in a page: it only opens what the app shares with visitors, and only on the sites the owner allowed. */
    publishableKey: string;
    /** The AgentRuntime API. Default https://api.agentruntime.io. */
    baseUrl?: string;
    /** Per-attempt timeout in ms. Default 30 s. */
    timeoutMs?: number;
    /** Retry settings. Reads retry 429 (when Retry-After is short) and 502/503/504; never 400, 401, 403 or 404. */
    retry?: RetryOptions;
    fetch?: typeof fetch;
    /** Test seam for retry backoff. */
    sleep?: (ms: number) => Promise<void>;
};

export type EmbedTransport = Transport & { readonly kind: "embed" };

const NOT_FOR_VISITORS = "Not available to visitors: embedded apps are read-only for signed-out viewers.";

const KNOWN_CODES: ReadonlySet<string> = new Set<EmbedErrorCode>(["invalid_key", "origin_not_allowed", "not_found", "rate_limited", "unavailable", "bad_input"]);

const STATUS_CODES: Record<number, EmbedErrorCode> = {
    400: "bad_input",
    401: "invalid_key",
    403: "origin_not_allowed",
    404: "not_found",
    429: "rate_limited",
    503: "unavailable",
};

/**
 * Why a browser may get no readable answer at all. The API sends CORS headers only once the key is known and the
 * page's site is allowed, so a browser can't read a refusal: it reports a failed request, the same as being offline.
 */
const NO_ANSWER =
    "No answer could be read from AgentRuntime. Either the network failed, or the browser blocked the answer: " +
    "the API sends no CORS headers when the publishable key is unknown or revoked, embedding is off for the app, " +
    "or this site isn't in the app's allowed sites. The browser console shows the blocked request.";

/** The server's `{error, message}` body, or the status alone, as an `EmbedError`. Anything else is passed through. */
function toEmbedError(err: unknown): unknown {
    if (err instanceof NetworkError && err.code !== "timeout") return new NetworkError(NO_ANSWER, { cause: err });
    if (!(err instanceof AgentRuntimeError) || err.status === undefined || err instanceof EmbedError) return err;
    const status = err.status;
    const body = err.details && typeof err.details === "object" ? (err.details as Record<string, unknown>) : {};
    const named = typeof body.error === "string" && KNOWN_CODES.has(body.error) ? (body.error as EmbedErrorCode) : undefined;
    const code: EmbedErrorCode = named ?? STATUS_CODES[status] ?? (status >= 500 ? "unavailable" : "unknown");
    const retryAfterMs = (err as { retryAfterMs?: number }).retryAfterMs;
    return new EmbedError(err.message, {
        status,
        code,
        details: err.details,
        cause: err,
        retryAfterSeconds: code === "rate_limited" && retryAfterMs !== undefined ? Math.ceil(retryAfterMs / 1000) : undefined,
    });
}

/**
 * The public, read-only transport for signed-out visitors: `GET /v1/embed/apps/{id}` and `POST /v1/embed/render`
 * with an `X-AgentRuntime-Key` header. No cookies, no `Authorization` header. The browser sends `Origin`; the
 * owner's allowed-sites list decides whether the answer is given. Actions and live run updates aren't available.
 */
export function createEmbedTransport(options: EmbedTransportOptions): EmbedTransport {
    const key = options.publishableKey?.trim();
    if (!key) throw new ValidationError("publishableKey is required (ar_pk_…)", { code: "invalid_config" });
    if (isSecretKey(key)) {
        throw new SecretKeyError("publishableKey is a secret key (pat_…). Use the app's publishable key (ar_pk_…).");
    }
    if (!key.startsWith("ar_pk_")) throw new ValidationError("publishableKey should start with ar_pk_", { code: "invalid_config" });

    const http = new HttpEngine({
        baseUrl: options.baseUrl || DEFAULT_EMBED_BASE_URL,
        tokens: new TokenManager(undefined),
        headers: { "X-AgentRuntime-Key": key },
        timeoutMs: options.timeoutMs,
        credentials: "omit",
        retry: { statuses: [429, 502, 503, 504], maxRetryAfterMs: 5_000, ...options.retry },
        fetch: options.fetch,
        sleep: options.sleep,
    });

    const refuse = () => Promise.reject(new EmbedError(NOT_FOR_VISITORS, { code: "not_available" }));

    return {
        kind: "embed",
        async getApp({ appId, signal }): Promise<AppInfo> {
            if (!appId?.trim()) throw new ValidationError("Missing appId", { code: "invalid_request" });
            try {
                const app = await http.request<EmbedAppResponse>({
                    method: "GET",
                    path: `/v1/embed/apps/${encodeURIComponent(appId)}`,
                    idempotent: true,
                    signal,
                });
                return {
                    id: app.app_id ?? appId,
                    name: app.name ?? "",
                    defaultViewId: app.default_view_id ?? undefined,
                    navigation: (app.views ?? []).map((v) => ({ label: v.name || v.view_id, view_id: v.view_id })),
                };
            } catch (err) {
                throw toEmbedError(err);
            }
        },
        async render(params: RenderParams): Promise<RenderResponse> {
            if (!params.appId?.trim() || !params.viewId?.trim()) throw new ValidationError("Missing appId, viewId", { code: "invalid_request" });
            try {
                return await http.request<RenderResponse>({
                    method: "POST",
                    path: "/v1/embed/render",
                    body: { app_id: params.appId, view_id: params.viewId, inputs: params.inputs ?? {} },
                    idempotent: true,
                    signal: params.signal,
                });
            } catch (err) {
                throw toEmbedError(err);
            }
        },
        action: refuse,
        subscribeRun() {
            throw new EmbedError(NOT_FOR_VISITORS, { code: "not_available" });
        },
    };
}

type EmbedAppResponse = {
    app_id?: string;
    name?: string;
    default_view_id?: string | null;
    views?: { view_id: string; name?: string }[];
};
