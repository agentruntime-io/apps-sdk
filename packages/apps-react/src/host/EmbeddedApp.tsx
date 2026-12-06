import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from "react";
import {
    EmbedError,
    NetworkError,
    SecretKeyError,
    ValidationError,
    createEmbedTransport,
    type RenderResponse,
    type SurfaceComponentNode,
    type Transport,
} from "@agentruntime-labs/apps-js";
import { cn } from "../lib/cn";
import type { ComponentRegistry } from "../renderer/registry";
import { SurfaceRenderer } from "../renderer/SurfaceRenderer";
import { Button } from "../ui/button";
import { AlertIcon } from "../ui/icons";
import { AppRoot, type AppTheme, type ColorScheme } from "./theme";

export type EmbeddedAppProps = {
    /** The app's publishable key, `ar_pk_…`. Safe in a page; a secret key (`pat_…`) is refused. */
    publishableKey: string;
    /** App id. */
    appId: string;
    /** Screen (view id). Without it: the app's default screen, else its first screen. */
    view?: string;
    /** Values for the screen's input parameters. A change loads the screen again, after `inputsDebounceMs`. */
    inputs?: Record<string, string | number | boolean>;
    /** The AgentRuntime API. Default https://api.agentruntime.io. */
    baseUrl?: string;
    /** How long to wait after the last `inputs` change before loading again. Default 300 ms; 0 loads at once. */
    inputsDebounceMs?: number;
    className?: string;
    style?: CSSProperties;
    theme?: AppTheme;
    colorScheme?: ColorScheme;
    /** Custom primitives by kind. */
    components?: ComponentRegistry;
    /** Draw the screen in a bordered card. Default true. */
    frame?: boolean;
    /** Shown while the screen loads for the first time. */
    loadingFallback?: ReactNode;
    /** Replaces the built-in error state. */
    errorFallback?: (error: unknown, retry: () => void) => ReactNode;
    /** Called with every load error (typed errors from @agentruntime-labs/apps-js). */
    onError?: (error: unknown) => void;
    /** Test seam / custom transport. Default: the embed transport for `publishableKey`. */
    transport?: Transport;
};

/** Plain words for each reason a visitor screen didn't load. */
export function embedErrorMessage(error: unknown): { title: string; detail: string } {
    if (error instanceof EmbedError) {
        switch (error.code) {
            case "invalid_key":
                return { title: "This app can't be shown", detail: "It's turned off, or its access key isn't valid." };
            case "origin_not_allowed":
                return { title: "This site isn't allowed to show this app", detail: "The app's owner needs to add this site to the app's allowed sites." };
            case "not_found":
                return { title: "App not found", detail: "This app or screen isn't available to visitors." };
            case "rate_limited":
                return {
                    title: "Too many requests",
                    detail: error.retryAfterSeconds
                        ? `Please try again in ${error.retryAfterSeconds} ${error.retryAfterSeconds === 1 ? "second" : "seconds"}.`
                        : "Please try again in a moment.",
                };
            case "unavailable":
                return { title: "Temporarily unavailable", detail: "This app can't be loaded right now. Please try again shortly." };
            case "bad_input":
                return { title: "Those values can't be used", detail: error.message || "One of the values given to this app isn't valid." };
            default:
                return { title: "Unable to load this app", detail: "Something went wrong. Please try again." };
        }
    }
    if (error instanceof SecretKeyError) {
        return { title: "This app isn't set up correctly", detail: "A secret key was given. Use the app's publishable key (it starts with ar_pk_)." };
    }
    if (error instanceof ValidationError) {
        return { title: "This app isn't set up correctly", detail: error.message };
    }
    if (error instanceof NetworkError) {
        if (error.code === "timeout") return { title: "This app is taking too long to load", detail: "Please try again." };
        // A browser can't read a refused key or site (no CORS headers), so it looks like a failed request: say what it may be.
        return {
            title: "This app can't be shown right now",
            detail: "It may be turned off, or this site may not be allowed to show it. If you're offline, check your connection.",
        };
    }
    return { title: "Unable to load this app", detail: "Something went wrong. Please try again." };
}

/** Visitors can't act, so nothing the server sent may carry an event; a tree that does (a bug) is cleaned here too. */
export function withoutEvents(node: SurfaceComponentNode): SurfaceComponentNode {
    const { events: _events, ...rest } = node;
    return { ...rest, children: node.children?.map(withoutEvents) };
}

/** A stable key for an inputs object (key order doesn't matter). */
function inputsKey(inputs: EmbeddedAppProps["inputs"]): string {
    return JSON.stringify(Object.entries(inputs ?? {}).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
}

function Skeleton({ className }: { className?: string }) {
    return <div className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

function ErrorState({ error, onRetry }: { error: unknown; onRetry: () => void }) {
    const { title, detail } = embedErrorMessage(error);
    const code = error instanceof EmbedError ? error.code : "error";
    // Retrying can't fix a key or a site list; offer it only where trying again can help.
    const canRetry = !(error instanceof EmbedError) || ["rate_limited", "unavailable", "unknown", "bad_input"].includes(error.code);
    return (
        <div className="flex flex-col items-center gap-2 rounded-lg border bg-card px-4 py-8 text-center" role="alert" data-ar-part="embed-error" data-ar-error={code}>
            <AlertIcon className="h-5 w-5 text-destructive" />
            <p className="text-sm font-medium">{title}</p>
            <p className="text-sm text-muted-foreground">{detail}</p>
            {canRetry ? (
                <Button type="button" size="sm" variant="outline" onClick={onRetry}>
                    Try again
                </Button>
            ) : null}
        </div>
    );
}

type State = { key: string; screen: string; data: RenderResponse | null; error: unknown; fetching: boolean };

/**
 * A read-only screen for signed-out visitors, loaded through the public `/v1/embed/*` API.
 *
 * ```tsx
 * <AgentRuntimeApp publishableKey="ar_pk_…" appId="app_…" inputs={{ q: search }} />
 * ```
 */
export function EmbeddedApp({
    publishableKey,
    appId,
    view,
    inputs,
    baseUrl,
    inputsDebounceMs = 300,
    className,
    style,
    theme,
    colorScheme,
    components,
    frame = true,
    loadingFallback,
    errorFallback,
    onError,
    transport: givenTransport,
}: EmbeddedAppProps) {
    const callbackRef = useRef(onError);
    callbackRef.current = onError;

    // A bad key is a setup problem: show it, send nothing.
    const built = useMemo<{ transport: Transport | null; error: unknown }>(() => {
        if (givenTransport) return { transport: givenTransport, error: null };
        try {
            return { transport: createEmbedTransport({ publishableKey, baseUrl }), error: null };
        } catch (error) {
            return { transport: null, error };
        }
    }, [givenTransport, publishableKey, baseUrl]);
    const transport = built.transport;

    // Screen: the prop, else the app's default or first screen (one getApp call).
    const [pickedView, setPickedView] = useState<{ appId: string; viewId: string; error: unknown } | null>(null);
    const [pickTick, setPickTick] = useState(0);
    const [renderTick, setRenderTick] = useState(0);
    useEffect(() => {
        if (!transport || view || !appId) return;
        let cancelled = false;
        const controller = new AbortController();
        void (async () => {
            try {
                const info = await transport.getApp!({ appId, signal: controller.signal });
                if (!cancelled) setPickedView({ appId, viewId: info.defaultViewId || info.navigation[0]?.view_id || "", error: null });
            } catch (error) {
                if (cancelled) return;
                setPickedView({ appId, viewId: "", error });
                callbackRef.current?.(error);
            }
        })();
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [transport, appId, view, pickTick]);
    const picked = pickedView?.appId === appId ? pickedView : null;
    const viewId = view || picked?.viewId || "";
    const pickError = !view ? (picked?.error ?? null) : null;

    // Inputs: the first load is immediate; later changes wait for typing to settle.
    const liveKey = inputsKey(inputs);
    const inputsRef = useRef(inputs);
    inputsRef.current = inputs;
    const [settledKey, setSettledKey] = useState(liveKey);
    useEffect(() => {
        if (liveKey === settledKey) return;
        if (inputsDebounceMs <= 0) {
            setSettledKey(liveKey);
            return;
        }
        const timer = setTimeout(() => setSettledKey(liveKey), inputsDebounceMs);
        return () => clearTimeout(timer);
    }, [liveKey, settledKey, inputsDebounceMs]);

    const [state, setState] = useState<State>({ key: "", screen: "", data: null, error: null, fetching: false });
    const renderKey = JSON.stringify([appId, viewId, settledKey]);
    useEffect(() => {
        if (!transport || !appId || !viewId) return;
        let cancelled = false;
        const controller = new AbortController();
        // Same app and screen: keep what's shown while the new values load. A different screen starts over.
        const screen = JSON.stringify([appId, viewId]);
        setState((prev) => ({ key: renderKey, screen, data: prev.screen === screen ? prev.data : null, error: null, fetching: true }));
        const values = Object.fromEntries(JSON.parse(settledKey) as [string, string | number | boolean][]);
        transport
            .render({ appId, viewId, inputs: values, signal: controller.signal })
            .then((data) => !cancelled && setState({ key: renderKey, screen, data, error: null, fetching: false }))
            .catch((error) => {
                if (cancelled) return;
                setState((prev) => ({ ...prev, key: renderKey, error, fetching: false }));
                callbackRef.current?.(error);
            });
        return () => {
            cancelled = true;
            controller.abort();
        };
        // settledKey is inside renderKey; the settled values are read from it so a typing burst can't leak in.
    }, [transport, appId, viewId, renderKey, renderTick]);

    const retryPick = pickError !== null || (!view && !picked);
    const retry = useCallback(() => (retryPick ? setPickTick((n) => n + 1) : setRenderTick((n) => n + 1)), [retryPick]);
    const tree = useMemo(() => (state.data?.tree ? withoutEvents(state.data.tree) : null), [state.data]);

    const error = built.error ?? pickError ?? state.error;
    let body: ReactNode;
    if (error && !tree) {
        body = errorFallback ? errorFallback(error, retry) : <ErrorState error={error} onRetry={retry} />;
    } else if (!tree) {
        if (transport && appId && !viewId && picked && !picked.error) {
            body = <p className="py-10 text-center text-sm text-muted-foreground">This app has nothing to show yet.</p>;
        } else {
            body = loadingFallback ?? (
                <div className="flex w-full flex-col gap-4 rounded-lg border bg-card p-6" aria-busy="true" aria-label="Loading app" data-ar-part="loading">
                    <Skeleton className="h-4 w-24" />
                    <Skeleton className="h-9 w-full" />
                    <Skeleton className="h-20 w-full" />
                </div>
            );
        }
    } else {
        const empty = Array.isArray(tree.children) && tree.children.length === 0;
        body = (
            <>
                {error ? (
                    <div role="alert" className="mb-3 flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm" data-ar-part="refresh-error" data-ar-error={error instanceof EmbedError ? error.code : "error"}>
                        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                        <span className="flex-1">
                            Couldn't refresh this screen. {embedErrorMessage(error).title}. {embedErrorMessage(error).detail}
                        </span>
                        <button type="button" className="font-medium underline-offset-4 hover:underline" onClick={retry}>
                            Try again
                        </button>
                    </div>
                ) : null}
                <section
                    data-ar-part="screen"
                    className={cn("relative transition-opacity", frame && "rounded-lg border bg-card p-4 shadow-sm sm:p-6", state.fetching && "opacity-80")}
                    aria-busy={state.fetching || undefined}
                >
                    {empty ? (
                        <div className="py-10 text-center text-sm text-muted-foreground">This screen is empty.</div>
                    ) : (
                        // Always read-only, whatever the server says: no event handlers, so nothing can call an action.
                        <SurfaceRenderer node={tree} interactionMode="read_only" components={components} />
                    )}
                </section>
            </>
        );
    }

    return (
        <AppRoot theme={theme} colorScheme={colorScheme} className={className} style={style} data-ar-app={appId} data-ar-view={viewId} data-ar-embed="">
            {body}
        </AppRoot>
    );
}
