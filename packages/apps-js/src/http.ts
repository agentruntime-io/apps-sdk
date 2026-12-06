import { AgentRuntimeError, NetworkError, errorFromResponse, parseRetryAfter } from "./errors";
import { TokenManager } from "./tokens";

export type RetryOptions = {
    /** Extra attempts after the first. Default 2. */
    retries?: number;
    /** First backoff delay; doubles each attempt, with jitter. Default 300 ms. */
    baseDelayMs?: number;
    /** Longest wait between attempts, Retry-After included. Default 5 s. */
    maxDelayMs?: number;
    /** Statuses retried for reads (render, app info). Default 502, 503, 504. */
    statuses?: number[];
    /**
     * Statuses retried for actions. Default 503 only: an action can start a run, and a 502/504 may arrive after
     * the run started, so retrying could start it twice. Network errors are never retried for actions.
     */
    actionStatuses?: number[];
    /**
     * When the server's Retry-After is longer than this, don't wait and retry: fail at once so the caller can show
     * "try again in N seconds". Default: no limit (the wait is capped by `maxDelayMs`).
     */
    maxRetryAfterMs?: number;
};

export type HttpEngineOptions = {
    baseUrl: string;
    tokens: TokenManager;
    /** Headers added to every request (tenant, project, publishable key…). */
    headers?: Record<string, string | undefined>;
    /** Per-attempt timeout. Default 30 s. */
    timeoutMs?: number;
    retry?: RetryOptions;
    /** "omit" by default: the library authenticates with bearer tokens, not cookies. */
    credentials?: RequestCredentials;
    fetch?: typeof fetch;
    /** Test seam. */
    sleep?: (ms: number) => Promise<void>;
    random?: () => number;
};

export type HttpRequest = {
    method: "GET" | "POST";
    path: string;
    query?: Record<string, string | undefined>;
    body?: unknown;
    /** Reads are retried on 502/503/504 and network errors; actions (`false`) only on 503. */
    idempotent: boolean;
    signal?: AbortSignal;
};

const DEFAULT_STATUSES = [502, 503, 504];
const DEFAULT_ACTION_STATUSES = [503];

/** Backoff before attempt `attempt + 1` (attempt counts from 0): exponential with full jitter, or Retry-After. */
export function retryDelay(attempt: number, options: RetryOptions, retryAfterMs?: number, random: () => number = Math.random): number {
    const max = options.maxDelayMs ?? 5_000;
    if (retryAfterMs !== undefined) return Math.min(retryAfterMs, max);
    const base = options.baseDelayMs ?? 300;
    const ceiling = Math.min(max, base * 2 ** attempt);
    return Math.round(ceiling / 2 + (random() * ceiling) / 2);
}

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function joinUrl(baseUrl: string, path: string, query?: Record<string, string | undefined>): string {
    const base = baseUrl.replace(/\/+$/, "");
    const url = `${base}${path.startsWith("/") ? path : `/${path}`}`;
    const params = Object.entries(query ?? {}).filter((entry): entry is [string, string] => typeof entry[1] === "string");
    if (params.length === 0) return url;
    return `${url}?${new URLSearchParams(params).toString()}`;
}

/** JSON over fetch with a bearer token, a timeout, retries and typed errors. Shared by the HTTP transports. */
export class HttpEngine {
    private readonly fetchImpl: typeof fetch;
    private readonly sleep: (ms: number) => Promise<void>;
    private readonly random: () => number;

    constructor(private readonly options: HttpEngineOptions) {
        if (!options.baseUrl) throw new AgentRuntimeError("baseUrl is required", { code: "invalid_config" });
        const impl = options.fetch ?? (typeof fetch === "function" ? fetch : undefined);
        if (!impl) throw new AgentRuntimeError("No fetch implementation. Pass `fetch` in the client options.", { code: "invalid_config" });
        // Unbound window.fetch throws "Illegal invocation" in some browsers.
        this.fetchImpl = options.fetch ?? impl.bind(globalThis);
        this.sleep = options.sleep ?? defaultSleep;
        this.random = options.random ?? Math.random;
    }

    async request<T>(req: HttpRequest): Promise<T> {
        const retry = this.options.retry ?? {};
        const retries = Math.max(0, retry.retries ?? 2);
        const statuses = req.idempotent ? (retry.statuses ?? DEFAULT_STATUSES) : (retry.actionStatuses ?? DEFAULT_ACTION_STATUSES);
        let reauthenticated = false;
        let attempt = 0;
        for (;;) {
            let response: Response;
            try {
                response = await this.send(req);
            } catch (err) {
                if (err instanceof NetworkError && err.code !== "aborted" && req.idempotent && attempt < retries) {
                    await this.sleep(retryDelay(attempt, retry, undefined, this.random));
                    attempt++;
                    continue;
                }
                throw err;
            }
            if (response.ok) return (await readBody(response)) as T;

            const body = await readBody(response).catch(() => undefined);
            // A 401 means nothing ran: get a fresh token and try once more.
            if (response.status === 401 && !reauthenticated && this.options.tokens.hasProvider) {
                reauthenticated = true;
                this.options.tokens.invalidate();
                continue;
            }
            const retryAfter = parseRetryAfter(response.headers.get("retry-after"));
            const tooLong = retryAfter !== undefined && retry.maxRetryAfterMs !== undefined && retryAfter > retry.maxRetryAfterMs;
            if (statuses.includes(response.status) && attempt < retries && !tooLong) {
                await this.sleep(retryDelay(attempt, retry, retryAfter, this.random));
                attempt++;
                continue;
            }
            throw errorFromResponse(response.status, body, response.headers, response.statusText);
        }
    }

    private async send(req: HttpRequest): Promise<Response> {
        const token = await this.options.tokens.get();
        if (req.signal?.aborted) throw new NetworkError("Request cancelled", { code: "aborted" });
        const headers: Record<string, string> = { Accept: "application/json" };
        for (const [key, value] of Object.entries(this.options.headers ?? {})) {
            if (value) headers[key] = value;
        }
        if (token) headers.Authorization = `Bearer ${token}`;
        if (req.body !== undefined) headers["Content-Type"] = "application/json";

        const controller = new AbortController();
        const timeoutMs = this.options.timeoutMs ?? 30_000;
        let timedOut = false;
        const timer = timeoutMs > 0 ? setTimeout(() => ((timedOut = true), controller.abort()), timeoutMs) : undefined;
        const onAbort = () => controller.abort();
        req.signal?.addEventListener("abort", onAbort, { once: true });
        try {
            return await this.fetchImpl(joinUrl(this.options.baseUrl, req.path, req.query), {
                method: req.method,
                headers,
                body: req.body === undefined ? undefined : JSON.stringify(req.body),
                credentials: this.options.credentials ?? "omit",
                signal: controller.signal,
            });
        } catch (err) {
            if (timedOut) throw new NetworkError(`No answer within ${timeoutMs} ms`, { code: "timeout", cause: err });
            if (req.signal?.aborted) throw new NetworkError("Request cancelled", { code: "aborted", cause: err });
            throw new NetworkError(`Couldn't reach AgentRuntime: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
        } finally {
            if (timer) clearTimeout(timer);
            req.signal?.removeEventListener("abort", onAbort);
        }
    }
}

async function readBody(response: Response): Promise<unknown> {
    if (response.status === 204) return undefined;
    const text = await response.text();
    if (!text) return undefined;
    try {
        return JSON.parse(text);
    } catch {
        return text;
    }
}
