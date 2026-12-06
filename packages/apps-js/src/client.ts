import { createConsoleTransport, type ConsoleTransportOptions } from "./consoleTransport";
import { createEmbedTransport } from "./embedTransport";
import { AgentRuntimeError, NotImplementedError } from "./errors";
import type { Transport } from "./transport";
import type { ActionParams, ActionResult, AppInfo, RenderParams, RenderResponse } from "./types";

export type ClientOptions = Omit<ConsoleTransportOptions, "baseUrl"> & {
    /** The AgentRuntime API, e.g. https://api.agentruntime.io. Not needed with a custom `transport`. */
    baseUrl?: string;
    /** `ar_pk_…`, required by the `/v1/embed/*` transport; the Console transport ignores it. */
    publishableKey?: string;
    /**
     * "console" (default): today's `/v1/surfaces/*` API. "embed": the public, read-only `/v1/embed/*` API for signed-out visitors (needs `publishableKey`).
     * Or any `Transport`, e.g. `createMockTransport` for tests and demos.
     */
    transport?: "console" | "embed" | Transport;
};

export type AgentRuntimeClient = {
    readonly transport: Transport;
    render(params: RenderParams): Promise<RenderResponse>;
    action(params: ActionParams): Promise<ActionResult>;
    /** App name, screen tabs and default screen. Throws NotImplementedError when the transport can't tell. */
    getApp(params: { appId: string; signal?: AbortSignal }): Promise<AppInfo>;
};

function pickTransport(options: ClientOptions): Transport {
    const choice = options.transport ?? "console";
    if (typeof choice === "object") return choice;
    if (choice === "embed") {
        return createEmbedTransport({
            baseUrl: options.baseUrl,
            publishableKey: options.publishableKey ?? "",
            timeoutMs: options.timeoutMs,
            retry: options.retry,
            fetch: options.fetch,
        });
    }
    if (!options.baseUrl) throw new AgentRuntimeError("baseUrl is required", { code: "invalid_config" });
    return createConsoleTransport({ ...options, baseUrl: options.baseUrl });
}

/**
 * The AgentRuntime Apps client.
 *
 * ```ts
 * const client = createClient({ baseUrl: "https://api.agentruntime.io", getToken: () => session.getToken() });
 * const screen = await client.render({ appId: "app_…", viewId: "orders" });
 * ```
 */
export function createClient(options: ClientOptions): AgentRuntimeClient {
    const transport = pickTransport(options);
    return {
        transport,
        render: (params) => transport.render(params),
        action: (params) => transport.action(params),
        getApp: (params) =>
            transport.getApp
                ? transport.getApp(params)
                : Promise.reject(new NotImplementedError(`The ${transport.kind} transport can't load app details. Pass the screen to show.`)),
    };
}
