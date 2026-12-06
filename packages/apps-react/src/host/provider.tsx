import { createContext, useContext, useMemo, useRef, type ReactNode } from "react";
import { createClient, type AgentRuntimeClient, type ClientOptions, type TokenProvider } from "@agentruntime-labs/apps-js";
import type { ComponentRegistry } from "../renderer/registry";
import type { AppTheme, ColorScheme } from "./theme";

type AgentRuntimeContextValue = {
    client: AgentRuntimeClient;
    components?: ComponentRegistry;
    theme?: AppTheme;
    colorScheme?: ColorScheme;
};

const AgentRuntimeContext = createContext<AgentRuntimeContextValue | null>(null);

export type AgentRuntimeProviderProps = {
    /** The AgentRuntime API, e.g. https://api.agentruntime.io. */
    baseUrl?: string;
    /**
     * Returns the bearer token (or `{ token, expiresAt }`). With a backend: fetch it from your token endpoint.
     * Without: return your login provider's JWT. May change identity between renders; the latest one is used.
     */
    getToken?: TokenProvider;
    /** `ar_pk_…`, for the future `/v1/embed/*` API. Today's Console API ignores it. */
    publishableKey?: string;
    tenantId?: string;
    projectId?: string;
    /** "console" (default), "embed" (not built yet), or a custom Transport such as `createMockTransport(…)`. */
    transport?: ClientOptions["transport"];
    /** Retries, timeout, render host, fetch… passed to `createClient`. */
    clientOptions?: Omit<ClientOptions, "baseUrl" | "getToken" | "publishableKey" | "tenantId" | "projectId" | "transport">;
    /** A ready client; the connection props above are ignored when it's given. */
    client?: AgentRuntimeClient;
    /** Custom primitives by kind for every app inside. */
    components?: ComponentRegistry;
    theme?: AppTheme;
    colorScheme?: ColorScheme;
    children?: ReactNode;
};

/** Connects the AgentRuntime apps inside it to your workspace. */
export function AgentRuntimeProvider({
    baseUrl,
    getToken,
    publishableKey,
    tenantId,
    projectId,
    transport,
    clientOptions,
    client: givenClient,
    components,
    theme,
    colorScheme,
    children,
}: AgentRuntimeProviderProps) {
    // Inline getToken functions change on every render; read the latest through a ref instead of rebuilding the client.
    const getTokenRef = useRef(getToken);
    getTokenRef.current = getToken;
    const hasToken = Boolean(getToken);
    const optionsKey = JSON.stringify(clientOptions ?? {});

    const client = useMemo(() => {
        if (givenClient) return givenClient;
        return createClient({
            ...clientOptions,
            baseUrl,
            publishableKey,
            tenantId,
            projectId,
            transport,
            getToken: hasToken ? () => getTokenRef.current?.() : undefined,
        });
        // clientOptions is compared by value (optionsKey).
    }, [givenClient, baseUrl, publishableKey, tenantId, projectId, transport, hasToken, optionsKey]);

    const value = useMemo(() => ({ client, components, theme, colorScheme }), [client, components, theme, colorScheme]);
    return <AgentRuntimeContext.Provider value={value}>{children}</AgentRuntimeContext.Provider>;
}

/** The provider's client and defaults. Throws outside `<AgentRuntimeProvider>`. */
export function useAgentRuntime(): AgentRuntimeContextValue {
    const value = useContext(AgentRuntimeContext);
    if (!value) throw new Error("useAgentRuntime: wrap your app in <AgentRuntimeProvider>.");
    return value;
}

/** Like useAgentRuntime, but null outside a provider. */
export function useOptionalAgentRuntime(): AgentRuntimeContextValue | null {
    return useContext(AgentRuntimeContext);
}
