import { vi } from "vitest";

export type FakeCall = { url: string; init: RequestInit; body: unknown; headers: Record<string, string> };

export function jsonResponse(status: number, body: unknown, headers: Record<string, string> = {}): Response {
    return new Response(body === undefined ? null : JSON.stringify(body), {
        status,
        headers: { "Content-Type": "application/json", ...headers },
    });
}

/** A fetch that answers from a queue of responses (or functions) and records each request. */
export function fakeFetch(...answers: (Response | Error | ((call: FakeCall) => Response | Promise<Response>))[]) {
    const calls: FakeCall[] = [];
    const fn = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
        const headers = Object.fromEntries(Object.entries((init.headers ?? {}) as Record<string, string>));
        const call: FakeCall = {
            url: String(input),
            init,
            body: typeof init.body === "string" ? JSON.parse(init.body) : undefined,
            headers,
        };
        calls.push(call);
        const next = answers.shift();
        if (!next) throw new Error(`unexpected request ${call.url}`);
        if (next instanceof Error) throw next;
        if (typeof next === "function") return next(call);
        return next;
    });
    return { fetch: fn as unknown as typeof fetch, calls };
}

/** An unsigned JWT with the given claims (the client only reads `exp`). */
export function fakeJwt(claims: Record<string, unknown>): string {
    const encode = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");
    return `${encode({ alg: "RS256", typ: "JWT" })}.${encode(claims)}.signature`;
}

export const noSleep = () => Promise.resolve();
