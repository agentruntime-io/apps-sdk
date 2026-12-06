/**
 * Dev-server side of the live example: a small proxy at /ar-api that adds your AgentRuntime API key to requests,
 * so the key stays in this Node process and never reaches the browser. It plays the part of "your backend" in the
 * design's "with a backend" mode, for local use only.
 *
 * - Reads AR_* settings from examples/demo/.env.local (see .env.example). They have no VITE_ prefix, so Vite never
 *   puts them in browser code.
 * - Forwards only the routes the library uses: render, action, app details. Anything else gets 404.
 * - Read-only unless AR_ALLOW_ACTIONS=true: buttons that would start, approve or cancel runs get 403.
 * - Refuses cross-site requests, so another web page can't use your key through it.
 */
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Connect, Plugin } from "vite";

export const LIVE_API_PREFIX = "/ar-api";

export type LiveApiSettings = {
    apiUrl: string;
    apiKey?: string;
    tenantId?: string;
    projectId?: string;
    allowActions: boolean;
    appId?: string;
    viewId?: string;
};

/** The live example's settings from the loaded env (all variables, not only VITE_ ones). */
export function liveApiSettings(env: Record<string, string | undefined>): LiveApiSettings {
    const leaked = Object.entries(env).filter(([name, value]) => name.startsWith("VITE_") && value?.trim().startsWith("pat_"));
    if (leaked.length > 0) {
        throw new Error(
            `${leaked.map(([name]) => name).join(", ")} holds an API key, and VITE_ variables are bundled into browser code. Rename it to AR_API_KEY.`,
        );
    }
    const clean = (value: string | undefined) => value?.trim() || undefined;
    return {
        apiUrl: (clean(env.AR_API_URL) ?? "https://api.agentruntime.io").replace(/\/+$/, ""),
        apiKey: clean(env.AR_API_KEY),
        tenantId: clean(env.AR_TENANT_ID),
        projectId: clean(env.AR_PROJECT_ID),
        allowActions: clean(env.AR_ALLOW_ACTIONS)?.toLowerCase() === "true",
        appId: clean(env.AR_APP_ID),
        viewId: clean(env.AR_VIEW_ID),
    };
}

type Route = { method: "GET" | "POST"; pattern: RegExp; action?: boolean };

const ROUTES: Route[] = [
    { method: "POST", pattern: /^\/v1\/surfaces\/render$/ },
    { method: "POST", pattern: /^\/v1\/surfaces\/action$/, action: true },
    { method: "GET", pattern: /^\/v1\/surfaces\/apps\/[A-Za-z0-9_-]+$/ },
];

function sendJson(res: ServerResponse, status: number, body: unknown) {
    res.statusCode = status;
    res.setHeader("Content-Type", "application/json");
    res.setHeader("Cache-Control", "no-store");
    res.end(JSON.stringify(body));
}

function readBody(req: IncomingMessage): Promise<Buffer> {
    return new Promise((resolve, reject) => {
        const chunks: Buffer[] = [];
        req.on("data", (chunk: Buffer) => chunks.push(chunk));
        req.on("end", () => resolve(Buffer.concat(chunks)));
        req.on("error", reject);
    });
}

export function liveApiMiddleware(settings: LiveApiSettings, fetchImpl: typeof fetch = fetch): Connect.NextHandleFunction {
    return (req, res, next) => {
        if (!req.url?.startsWith(`${LIVE_API_PREFIX}/`)) return next();
        void (async () => {
            const url = new URL(req.url!.slice(LIVE_API_PREFIX.length), "http://local");
            // Browsers send Sec-Fetch-Site; anything but our own page is refused.
            const site = req.headers["sec-fetch-site"];
            if (site && site !== "same-origin" && site !== "none") {
                return sendJson(res, 403, { error: "cross_site", message: "The live example proxy only answers its own page." });
            }
            if (url.pathname === "/__info" && req.method === "GET") {
                return sendJson(res, 200, {
                    apiUrl: settings.apiUrl,
                    keyConfigured: Boolean(settings.apiKey),
                    actionsAllowed: settings.allowActions,
                    tenantConfigured: Boolean(settings.tenantId),
                    projectConfigured: Boolean(settings.projectId),
                    appId: settings.appId ?? "",
                    viewId: settings.viewId ?? "",
                });
            }
            const route = ROUTES.find((r) => r.method === req.method && r.pattern.test(url.pathname));
            if (!route) return sendJson(res, 404, { error: "not_proxied", message: `The live example doesn't forward ${req.method} ${url.pathname}.` });
            if (!settings.apiKey) {
                return sendJson(res, 401, { error: "no_api_key", message: "Set AR_API_KEY in examples/demo/.env.local, then restart the dev server." });
            }
            if (route.action && !settings.allowActions) {
                return sendJson(res, 403, {
                    error: "actions_disabled",
                    message: "This live example is read-only. Set AR_ALLOW_ACTIONS=true in .env.local to let buttons run workflows.",
                });
            }
            const headers: Record<string, string> = { Accept: "application/json", Authorization: `Bearer ${settings.apiKey}` };
            if (settings.tenantId) headers["X-Tenant-Id"] = settings.tenantId;
            if (settings.projectId) headers["X-Project-Id"] = settings.projectId;
            let body: Buffer | undefined;
            if (req.method === "POST") {
                body = await readBody(req);
                headers["Content-Type"] = "application/json";
            }
            let upstream: Response;
            try {
                upstream = await fetchImpl(`${settings.apiUrl}${url.pathname}${url.search}`, { method: req.method, headers, body });
            } catch (err) {
                return sendJson(res, 502, { error: "upstream_unreachable", message: `Couldn't reach ${settings.apiUrl}: ${err instanceof Error ? err.message : String(err)}` });
            }
            res.statusCode = upstream.status;
            for (const name of ["content-type", "retry-after"]) {
                const value = upstream.headers.get(name);
                if (value) res.setHeader(name, value);
            }
            res.setHeader("Cache-Control", "no-store");
            res.end(Buffer.from(await upstream.arrayBuffer()));
        })().catch((err) => sendJson(res, 500, { error: "proxy_failed", message: err instanceof Error ? err.message : String(err) }));
    };
}

/** Vite plugin: the /ar-api proxy on the dev server and on `vite preview`. */
export function liveApi(settings: LiveApiSettings): Plugin {
    const middleware = liveApiMiddleware(settings);
    return {
        name: "agentruntime-live-api",
        configureServer(server) {
            server.middlewares.use(middleware);
        },
        configurePreviewServer(server) {
            server.middlewares.use(middleware);
        },
    };
}
