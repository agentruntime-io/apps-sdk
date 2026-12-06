import { ValidationError } from "./errors";
import { HttpEngine, type RetryOptions } from "./http";
import { TokenManager, type TokenProvider } from "./tokens";
import type { Transport } from "./transport";
import type { ActionParams, ActionResult, AppInfo, RenderHost, RenderParams, RenderResponse, RunContext, SurfaceNavItem } from "./types";

export type HttpTransportOptions = {
    /** The AgentRuntime API, e.g. https://api.agentruntime.io. */
    baseUrl: string;
    /** Bearer token for each request; refreshed before it expires. */
    getToken?: TokenProvider;
    /** Workspace (X-Tenant-Id). Needed when the token can reach several workspaces. */
    tenantId?: string;
    /** Project (X-Project-Id). */
    projectId?: string;
    /** Extra headers on every request. */
    headers?: Record<string, string | undefined>;
    timeoutMs?: number;
    retry?: RetryOptions;
    /** Refresh tokens this long before they expire. Default 60 s. */
    refreshMarginMs?: number;
    /** "omit" by default. Use "include" only when the page shares Console's origin and relies on its cookie. */
    credentials?: RequestCredentials;
    fetch?: typeof fetch;
    /**
     * Lets a secret key (pat_…) be sent from a browser. Only for local experiments: anyone who opens the page can
     * read the key and act as you.
     */
    dangerouslyAllowSecretKeyInBrowser?: boolean;
    /** Test seam for retry backoff. */
    sleep?: (ms: number) => Promise<void>;
};

export type ConsoleTransportOptions = HttpTransportOptions & {
    /**
     * Render host sent to the server. Default "standalone", what Console's own app page sends: a full, interactive
     * screen. "embed" and "inline" are Console's chat/Space embeds, where browse screens without a run are read-only.
     * "preview" acts on the Studio draft and needs edit permission; every other host uses the latest shared version.
     */
    host?: RenderHost;
};

export type ConsoleTransport = Transport & {
    readonly kind: "console";
    readonly tokens: TokenManager;
};

/** Run context in the server's field names; empty fields are left out. */
export function wireContext(context: RunContext | undefined): Record<string, string> | undefined {
    if (!context) return undefined;
    const out: Record<string, string> = {};
    if (context.runId) out.run_id = context.runId;
    if (context.taskId) out.task_id = context.taskId;
    if (context.workflowRef) out.workflow_ref = context.workflowRef;
    if (context.nodeId) out.node_id = context.nodeId;
    return out;
}

function requireIds(fields: Record<string, string | undefined>) {
    const missing = Object.entries(fields)
        .filter(([, value]) => !value || !value.trim())
        .map(([key]) => key);
    if (missing.length > 0) throw new ValidationError(`Missing ${missing.join(", ")}`, { code: "invalid_request" });
}

/**
 * Today's API: Console routes `/v1/surfaces/render` and `/v1/surfaces/action`, authenticated with a Console
 * bearer token (or, server-side, a PAT) plus optional tenant/project headers. The action route runs only the
 * steps the app stores; the step sent here selects which one and carries picked-row values.
 */
export function createConsoleTransport(options: ConsoleTransportOptions): ConsoleTransport {
    const tokens = new TokenManager(options.getToken, {
        refreshMarginMs: options.refreshMarginMs,
        refuseSecretKeysInBrowser: !options.dangerouslyAllowSecretKeyInBrowser,
    });
    const http = new HttpEngine({
        baseUrl: options.baseUrl,
        tokens,
        headers: { ...options.headers, "X-Tenant-Id": options.tenantId, "X-Project-Id": options.projectId },
        timeoutMs: options.timeoutMs,
        retry: options.retry,
        credentials: options.credentials,
        fetch: options.fetch,
        sleep: options.sleep,
    });
    const host: RenderHost = options.host ?? "standalone";

    return {
        kind: "console",
        tokens,
        async render(params: RenderParams): Promise<RenderResponse> {
            requireIds({ appId: params.appId, viewId: params.viewId });
            return http.request<RenderResponse>({
                method: "POST",
                path: "/v1/surfaces/render",
                body: {
                    app_instance_id: params.appId,
                    view_id: params.viewId,
                    host,
                    context: wireContext(params.context) ?? {},
                },
                idempotent: true,
                signal: params.signal,
            });
        },
        async action(params: ActionParams): Promise<ActionResult> {
            requireIds({ appId: params.appId, viewId: params.viewId, componentId: params.componentId });
            const result = await http.request<ActionResult | undefined>({
                method: "POST",
                path: "/v1/surfaces/action",
                body: {
                    app_instance_id: params.appId,
                    view_id: params.viewId,
                    component_id: params.componentId,
                    event: params.event,
                    action: params.step,
                    context: wireContext(params.context) ?? {},
                    draft: params.values,
                    host,
                },
                idempotent: false,
                signal: params.signal,
            });
            return result && typeof result === "object" ? result : {};
        },
        async getApp({ appId, signal }): Promise<AppInfo> {
            requireIds({ appId });
            const app = await http.request<Record<string, unknown>>({
                method: "GET",
                path: `/v1/surfaces/apps/${encodeURIComponent(appId)}`,
                query: { version: host === "preview" ? undefined : "shared" },
                idempotent: true,
                signal,
            });
            return appInfoFromSurfaceApp(app);
        },
    };
}

/** Maps the Console `SurfaceApp` record to `AppInfo`. */
export function appInfoFromSurfaceApp(app: Record<string, unknown>): AppInfo {
    const manifest = (app.manifest && typeof app.manifest === "object" ? app.manifest : {}) as Record<string, unknown>;
    const navigation = Array.isArray(manifest.navigation)
        ? (manifest.navigation as Partial<SurfaceNavItem>[])
              .filter((entry) => entry && typeof entry.view_id === "string" && entry.view_id)
              .map((entry) => ({ view_id: entry.view_id!, label: typeof entry.label === "string" && entry.label ? entry.label : entry.view_id! }))
        : [];
    const str = (value: unknown) => (typeof value === "string" && value ? value : undefined);
    return {
        id: String(app.id ?? ""),
        name: String(app.name ?? ""),
        description: str(app.description),
        defaultViewId: str(app.default_view_id) ?? str(manifest.default_view_id),
        navigation,
        releaseVersion: typeof app.release_version === "number" ? app.release_version : undefined,
    };
}
