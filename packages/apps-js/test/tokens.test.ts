import { afterEach, describe, expect, it, vi } from "vitest";
import { SecretKeyError, TokenError, TokenManager, jwtExpiry } from "../src";
import { fakeJwt } from "./helpers";

afterEach(() => {
    vi.unstubAllGlobals();
});

describe("jwtExpiry", () => {
    it("reads exp from a JWT and ignores anything else", () => {
        expect(jwtExpiry(fakeJwt({ exp: 1_800_000_000 }))).toBe(1_800_000_000_000);
        expect(jwtExpiry(fakeJwt({ sub: "u1" }))).toBeUndefined();
        expect(jwtExpiry("opaque-token")).toBeUndefined();
        expect(jwtExpiry("a.not-base64-json.c")).toBeUndefined();
    });
});

describe("TokenManager", () => {
    it("caches a token until shortly before it expires, then refreshes", async () => {
        let now = 1_000_000;
        let n = 0;
        const provider = vi.fn(() => ({ token: `t${++n}`, expiresAt: now + 15 * 60_000 }));
        const tokens = new TokenManager(provider, { now: () => now });

        expect(await tokens.get()).toBe("t1");
        now += 10 * 60_000;
        expect(await tokens.get()).toBe("t1");
        expect(provider).toHaveBeenCalledTimes(1);

        // Inside the 60 s margin before expiry: refreshed before it runs out.
        now += 4 * 60_000 + 1;
        expect(await tokens.get()).toBe("t2");
        expect(provider).toHaveBeenCalledTimes(2);
    });

    it("reads the expiry from a JWT's exp claim", async () => {
        let now = 1_700_000_000_000;
        const first = fakeJwt({ exp: now / 1000 + 300 });
        const second = fakeJwt({ exp: now / 1000 + 900 });
        const provider = vi.fn().mockResolvedValueOnce(first).mockResolvedValueOnce(second);
        const tokens = new TokenManager(provider, { now: () => now });

        expect(await tokens.get()).toBe(first);
        now += 241_000; // 59 s left
        expect(await tokens.get()).toBe(second);
    });

    it("caps the margin at half the lifetime, so short tokens aren't refreshed on every call", async () => {
        let now = 0;
        const provider = vi.fn(() => ({ token: "short", expiresAt: now + 30_000 }));
        const tokens = new TokenManager(provider, { now: () => now });
        await tokens.get();
        now = 10_000;
        await tokens.get();
        expect(provider).toHaveBeenCalledTimes(1);
        now = 15_001;
        await tokens.get();
        expect(provider).toHaveBeenCalledTimes(2);
    });

    it("shares one refresh between concurrent callers", async () => {
        let resolve!: (value: string) => void;
        const provider = vi.fn(() => new Promise<string>((r) => (resolve = r)));
        const tokens = new TokenManager(provider);
        const all = Promise.all([tokens.get(), tokens.get(), tokens.get()]);
        resolve("shared");
        expect(await all).toEqual(["shared", "shared", "shared"]);
        expect(provider).toHaveBeenCalledTimes(1);
    });

    it("keeps an opaque token until invalidated", async () => {
        const provider = vi.fn().mockResolvedValueOnce("opaque-1").mockResolvedValueOnce("opaque-2");
        const tokens = new TokenManager(provider);
        expect(await tokens.get()).toBe("opaque-1");
        expect(await tokens.get()).toBe("opaque-1");
        tokens.invalidate();
        expect(await tokens.get()).toBe("opaque-2");
    });

    it("keeps using a still-valid token when the early refresh fails", async () => {
        let now = 0;
        const provider = vi
            .fn()
            .mockResolvedValueOnce({ token: "good", expiresAt: 600_000 })
            .mockRejectedValueOnce(new Error("token endpoint down"));
        const tokens = new TokenManager(provider, { now: () => now });
        await tokens.get();
        now = 590_000;
        expect(await tokens.get()).toBe("good");
    });

    it("reports a failing getToken() as TokenError once the token has expired", async () => {
        let now = 0;
        const provider = vi
            .fn()
            .mockResolvedValueOnce({ token: "good", expiresAt: 60_000 })
            .mockRejectedValueOnce(new Error("token endpoint down"));
        const tokens = new TokenManager(provider, { now: () => now });
        await tokens.get();
        now = 61_000;
        await expect(tokens.get()).rejects.toBeInstanceOf(TokenError);
    });

    it("returns null with no provider or no signed-in user", async () => {
        expect(await new TokenManager(undefined).get()).toBeNull();
        expect(await new TokenManager(() => null).get()).toBeNull();
    });

    it("refuses a secret key in a browser", async () => {
        vi.stubGlobal("window", {});
        vi.stubGlobal("document", {});
        await expect(new TokenManager(() => "pat_live_123").get()).rejects.toBeInstanceOf(SecretKeyError);
        expect(await new TokenManager(() => "pat_live_123", { refuseSecretKeysInBrowser: false }).get()).toBe("pat_live_123");
    });

    it("accepts a secret key on a server", async () => {
        expect(await new TokenManager(() => "pat_server_side").get()).toBe("pat_server_side");
    });
});
