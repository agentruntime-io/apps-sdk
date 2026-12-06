import { SecretKeyError, TokenError } from "./errors";

/** What `getToken()` may return: the token itself, or the token with its expiry. */
export type TokenResult = {
    token: string;
    /** When the token stops working: epoch milliseconds, a Date or an ISO string. Read from the JWT `exp` when left out. */
    expiresAt?: number | Date | string;
};

/**
 * Supplies the bearer token. Two modes (design §6.2):
 * - with a backend: fetch a short-lived token from your own endpoint;
 * - without a backend: return your login provider's JWT (Clerk, Auth0, Firebase…).
 * Return null/undefined when there is no signed-in user.
 */
export type TokenProvider = () => Promise<string | TokenResult | null | undefined> | string | TokenResult | null | undefined;

export type TokenManagerOptions = {
    /** Refresh this long before the token expires. Default 60 s (capped at half the token's lifetime). */
    refreshMarginMs?: number;
    /** Refuse `pat_…` secret keys in browsers. Default true. */
    refuseSecretKeysInBrowser?: boolean;
    now?: () => number;
};

type CachedToken = { token: string; expiresAt?: number; fetchedAt: number };

const DEFAULT_REFRESH_MARGIN_MS = 60_000;

/** True when running in a browser page (not Node, not a worker without a document). */
export function isBrowser(): boolean {
    return typeof window !== "undefined" && typeof document !== "undefined";
}

/** True for AgentRuntime secret keys (personal access tokens), which must never ship in a browser bundle. */
export function isSecretKey(token: string): boolean {
    return token.startsWith("pat_");
}

/** The `exp` claim of a JWT in epoch ms, without verifying it. Undefined for anything that isn't a JWT. */
export function jwtExpiry(token: string): number | undefined {
    const parts = token.split(".");
    if (parts.length !== 3 || !parts[1]) return undefined;
    try {
        const payload = JSON.parse(base64UrlDecode(parts[1])) as { exp?: unknown };
        return typeof payload.exp === "number" && Number.isFinite(payload.exp) ? payload.exp * 1000 : undefined;
    } catch {
        return undefined;
    }
}

function base64UrlDecode(segment: string): string {
    const base64 = segment.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(segment.length / 4) * 4, "=");
    if (typeof atob === "function") {
        const binary = atob(base64);
        const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    }
    const buffer = (globalThis as { Buffer?: { from(input: string, enc: string): { toString(enc: string): string } } }).Buffer;
    if (!buffer) throw new Error("no base64 decoder");
    return buffer.from(base64, "base64").toString("utf8");
}

function toEpochMs(value: TokenResult["expiresAt"]): number | undefined {
    if (value === undefined || value === null) return undefined;
    if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
    const ms = value instanceof Date ? value.getTime() : Date.parse(value);
    return Number.isFinite(ms) ? ms : undefined;
}

/**
 * Caches the token from `getToken()` and refreshes it shortly before it expires. Concurrent callers share one
 * refresh. Tokens with no known expiry (opaque strings) are kept until `invalidate()`, which the HTTP layer calls
 * on a 401.
 */
export class TokenManager {
    private cached: CachedToken | null = null;
    private inflight: Promise<string | null> | null = null;
    private readonly margin: number;
    private readonly refuseSecretKeys: boolean;
    private readonly now: () => number;

    constructor(
        private readonly provider: TokenProvider | undefined,
        options: TokenManagerOptions = {},
    ) {
        this.margin = options.refreshMarginMs ?? DEFAULT_REFRESH_MARGIN_MS;
        this.refuseSecretKeys = options.refuseSecretKeysInBrowser ?? true;
        this.now = options.now ?? (() => Date.now());
    }

    get hasProvider(): boolean {
        return Boolean(this.provider);
    }

    /** A token that is good for at least the refresh margin, or null when there is no provider or no user. */
    async get(): Promise<string | null> {
        if (!this.provider) return null;
        const cached = this.cached;
        if (cached && !this.needsRefresh(cached)) return cached.token;
        try {
            return await this.refresh();
        } catch (err) {
            // Keep using a token that still works when its early refresh fails.
            if (cached && (cached.expiresAt === undefined || cached.expiresAt > this.now())) return cached.token;
            throw err;
        }
    }

    /** Asks `getToken()` again, sharing the call with anyone already waiting. */
    refresh(): Promise<string | null> {
        if (!this.provider) return Promise.resolve(null);
        if (!this.inflight) {
            this.inflight = this.load().finally(() => {
                this.inflight = null;
            });
        }
        return this.inflight;
    }

    /** Drops the cached token (after a 401), so the next `get()` asks again. */
    invalidate(): void {
        this.cached = null;
    }

    private needsRefresh(cached: CachedToken): boolean {
        if (cached.expiresAt === undefined) return false;
        const lifetime = cached.expiresAt - cached.fetchedAt;
        const margin = lifetime > 0 ? Math.min(this.margin, lifetime / 2) : this.margin;
        return this.now() >= cached.expiresAt - margin;
    }

    private async load(): Promise<string | null> {
        let result: Awaited<ReturnType<TokenProvider>>;
        try {
            result = await this.provider!();
        } catch (err) {
            throw new TokenError(`getToken() failed: ${err instanceof Error ? err.message : String(err)}`, { cause: err });
        }
        if (result === null || result === undefined || result === "") {
            this.cached = null;
            return null;
        }
        const token = typeof result === "string" ? result : result.token;
        if (typeof token !== "string" || !token.trim()) {
            throw new TokenError("getToken() returned something that isn't a token. Return a string or { token, expiresAt }.");
        }
        if (this.refuseSecretKeys && isSecretKey(token) && isBrowser()) {
            throw new SecretKeyError(
                "getToken() returned a secret key (pat_…). Secret keys must stay on your server: mint a short-lived token there and return that instead.",
            );
        }
        const expiresAt = (typeof result === "object" ? toEpochMs(result.expiresAt) : undefined) ?? jwtExpiry(token);
        this.cached = { token, expiresAt, fetchedAt: this.now() };
        return token;
    }
}
