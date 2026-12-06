/**
 * Typed errors. Every failure the client reports is an `AgentRuntimeError`; the subclasses say why, so callers can
 * `instanceof`-check instead of reading status codes.
 */

export type AgentRuntimeErrorOptions = {
    status?: number;
    code?: string;
    details?: unknown;
    cause?: unknown;
};

export class AgentRuntimeError extends Error {
    /** HTTP status, when the server answered. */
    readonly status?: number;
    /** Machine-readable reason, e.g. the server's `action_not_defined` or the client's `timeout`. */
    readonly code?: string;
    /** The server's response body, when there was one. */
    readonly details?: unknown;

    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message);
        this.name = "AgentRuntimeError";
        this.status = options.status;
        this.code = options.code;
        this.details = options.details;
        if (options.cause !== undefined) (this as { cause?: unknown }).cause = options.cause;
    }
}

/** The request never got an answer: offline, DNS, CORS, or the timeout ran out (`code: "timeout"`). */
export class NetworkError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, { code: "network_error", ...options });
        this.name = "NetworkError";
    }
}

/** 401: the token is missing, expired or not accepted. */
export class AuthenticationError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, { status: 401, ...options });
        this.name = "AuthenticationError";
    }
}

/** 403: signed in, but not allowed (e.g. `action_not_defined`: the step isn't one the app defines). */
export class PermissionError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, { status: 403, ...options });
        this.name = "PermissionError";
    }
}

/** 404: the app, screen or run doesn't exist (or belongs to another workspace). */
export class NotFoundError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, { status: 404, ...options });
        this.name = "NotFoundError";
    }
}

/** 400 / 409 / 422: the request was refused as it stands. */
export class ValidationError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, options);
        this.name = "ValidationError";
    }
}

/** 429: too many requests. `retryAfterMs` comes from the Retry-After header. */
export class RateLimitError extends AgentRuntimeError {
    readonly retryAfterMs?: number;

    constructor(message: string, options: AgentRuntimeErrorOptions & { retryAfterMs?: number } = {}) {
        super(message, { status: 429, ...options });
        this.name = "RateLimitError";
        this.retryAfterMs = options.retryAfterMs;
    }
}

/** 5xx after retries ran out. */
export class ServerError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, options);
        this.name = "ServerError";
    }
}

/** `getToken()` failed, or returned nothing when a token is needed. */
export class TokenError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, { code: "token_unavailable", ...options });
        this.name = "TokenError";
    }
}

/** A secret key (a PAT, `pat_…`) was about to be sent from a browser. */
export class SecretKeyError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, { code: "secret_key_in_browser", ...options });
        this.name = "SecretKeyError";
    }
}

/** The feature needs server routes that don't exist yet (the `/v1/embed/*` transport). */
export class NotImplementedError extends AgentRuntimeError {
    constructor(message: string, options: AgentRuntimeErrorOptions = {}) {
        super(message, { code: "not_implemented", ...options });
        this.name = "NotImplementedError";
    }
}

/** Why a visitor (embed) request failed. `unknown` covers anything the server didn't name. */
export type EmbedErrorCode =
    | "invalid_key"
    | "origin_not_allowed"
    | "not_found"
    | "rate_limited"
    | "unavailable"
    | "bad_input"
    | "not_available"
    | "unknown";

/**
 * A failed `/v1/embed/*` call. `code` says why, so a page can show the right words; `retryAfterSeconds` is set for
 * `rate_limited` when the server said how long to wait. Network failures stay `NetworkError`.
 */
export class EmbedError extends AgentRuntimeError {
    declare readonly code: EmbedErrorCode;
    readonly retryAfterSeconds?: number;

    constructor(message: string, options: Omit<AgentRuntimeErrorOptions, "code"> & { code: EmbedErrorCode; retryAfterSeconds?: number }) {
        super(message, options);
        this.name = "EmbedError";
        this.retryAfterSeconds = options.retryAfterSeconds;
    }
}

const CODE_RE = /^[a-z][a-z0-9_]*$/;

/** Builds the typed error for a non-2xx response. The API answers `{ error, message?, code? }`. */
export function errorFromResponse(status: number, body: unknown, headers?: Headers, statusText = ""): AgentRuntimeError {
    const record = body && typeof body === "object" ? (body as Record<string, unknown>) : {};
    const errorField = typeof record.error === "string" ? record.error : "";
    const messageField = typeof record.message === "string" ? record.message : "";
    // `error` is a code ("action_not_defined") on some routes and a sentence ("invalid request body") on others.
    const code = typeof record.code === "string" ? record.code : CODE_RE.test(errorField) ? errorField : undefined;
    const message =
        messageField ||
        (errorField && errorField !== code ? errorField : "") ||
        (typeof body === "string" && body.trim() ? body.trim().slice(0, 300) : "") ||
        code ||
        statusText ||
        `Request failed with status ${status}`;
    const options = { status, code, details: body };
    if (status === 401) return new AuthenticationError(message, options);
    if (status === 403) return new PermissionError(message, options);
    if (status === 404) return new NotFoundError(message, options);
    if (status === 429) return new RateLimitError(message, { ...options, retryAfterMs: parseRetryAfter(headers?.get("retry-after")) });
    if (status === 400 || status === 409 || status === 422) return new ValidationError(message, options);
    if (status >= 500) return new ServerError(message, options);
    return new AgentRuntimeError(message, options);
}

/** Retry-After as milliseconds: delta-seconds or an HTTP date. */
export function parseRetryAfter(value: string | null | undefined, now = Date.now()): number | undefined {
    if (!value) return undefined;
    const trimmed = value.trim();
    if (/^\d+(\.\d+)?$/.test(trimmed)) return Math.round(Number(trimmed) * 1000);
    const at = Date.parse(trimmed);
    return Number.isFinite(at) ? Math.max(0, at - now) : undefined;
}
