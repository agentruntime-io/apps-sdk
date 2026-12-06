import { useEffect, useId, useRef, type CSSProperties, type ReactNode } from "react";
import { AuthenticationError, NetworkError, NotFoundError, PermissionError, type InteractionMode } from "@agentruntime-labs/apps-js";
import { cn } from "../lib/cn";
import type { ComponentRegistry } from "../renderer/registry";
import { SurfaceRenderer } from "../renderer/SurfaceRenderer";
import { Button } from "../ui/button";
import { AlertIcon, CloseIcon, InfoIcon, SuccessIcon } from "../ui/icons";
import { EmbeddedApp, type EmbeddedAppProps } from "./EmbeddedApp";
import { useOptionalAgentRuntime } from "./provider";
import { AppRoot, type AppTheme, type ColorScheme } from "./theme";
import { useAgentRuntimeApp, type AppMessage, type UseAgentRuntimeAppOptions } from "./useAgentRuntimeApp";

export type AgentRuntimeConsoleAppProps = UseAgentRuntimeAppOptions & {
    className?: string;
    style?: CSSProperties;
    /** Overrides the provider's theme. */
    theme?: AppTheme;
    colorScheme?: ColorScheme;
    /** Custom primitives by kind, on top of the provider's. */
    components?: ComponentRegistry;
    /** Show step messages above the screen. Default true; `onMessage` is called either way. */
    showMessages?: boolean;
    /** How long a success or info message stays, in ms. Default 6000; 0 keeps it until dismissed. Warnings and errors always stay. */
    messageDurationMs?: number;
    /** Show the attached run (id, status, Start over). Default true. */
    showRunStatus?: boolean;
    /** Draw the screen in a bordered card. Default true. */
    frame?: boolean;
    /** Shown while the screen loads. */
    loadingFallback?: ReactNode;
    /** Shown when the screen can't load. */
    errorFallback?: (error: unknown, retry: () => void) => ReactNode;
};

/** Plain words for the reason codes render sends (the render route); a closed run sends its state. */
const REASON_TEXT: Record<string, string> = {
    embed_browse: "This screen is view-only here.",
    run_in_progress: "The workflow is still working on this. The screen updates when it's your turn.",
    completed: "This run has finished. There's nothing left to do here.",
    failed: "This run stopped with an error, so there's nothing to do here.",
    cancelled: "This run was cancelled.",
    canceled: "This run was cancelled.",
};

function interactionNotice(mode: InteractionMode, reason?: string): string | null {
    if (mode === "editable") return null;
    if (reason && REASON_TEXT[reason]) return REASON_TEXT[reason];
    // A sentence from the server is shown as it is; a bare code (a run state like "completed") gets the default text.
    if (reason && !/^[a-z0-9_]+$/.test(reason)) return reason;
    return mode === "closed" ? "This step is closed — nothing left to do here." : "This screen is read-only right now.";
}

/** Plain-language reason a screen didn't load. */
export function loadErrorMessage(error: unknown): string {
    if (error instanceof NotFoundError) return "This app or screen wasn't found. It may have been deleted, or it belongs to another workspace.";
    if (error instanceof AuthenticationError) return "Your session has ended. Sign in again to use this app.";
    if (error instanceof PermissionError) return "You don't have access to this app.";
    if (error instanceof NetworkError) return "Couldn't reach AgentRuntime. Check your connection and try again.";
    if (error instanceof Error && error.message) return error.message;
    return "The server didn't respond. Try again in a moment.";
}

function Skeleton({ className }: { className?: string }) {
    return <div className={cn("animate-pulse rounded-md bg-muted", className)} />;
}

function LoadingState() {
    return (
        <div className="flex w-full flex-col gap-4 rounded-lg border bg-card p-6" aria-busy="true" aria-label="Loading app" data-ar-part="loading">
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-9 w-full" />
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-20 w-full" />
            <Skeleton className="h-9 w-28" />
        </div>
    );
}

function MessageBanner({ message, onDismiss }: { message: AppMessage; onDismiss: () => void }) {
    return (
        <div
            role="status"
            data-ar-part="message"
            data-ar-tone={message.tone}
            className={cn(
                "flex items-start gap-2 rounded-md border px-3 py-2 text-sm",
                message.tone === "success" && "border-success/40 bg-success/10",
                message.tone === "info" && "border-info/40 bg-info/10",
                message.tone === "warning" && "border-warning/40 bg-warning/10",
                message.tone === "error" && "border-destructive/40 bg-destructive/10",
            )}
        >
            {message.tone === "error" || message.tone === "warning" ? (
                <AlertIcon className={cn("mt-0.5 h-4 w-4 shrink-0", message.tone === "error" && "text-destructive")} />
            ) : (
                <SuccessIcon className="mt-0.5 h-4 w-4 shrink-0" />
            )}
            <span className="flex-1">{message.text}</span>
            <button type="button" aria-label="Dismiss" onClick={onDismiss}>
                <CloseIcon className="h-4 w-4" />
            </button>
        </div>
    );
}

/** The event's confirm question, drawn inside the app root so it keeps the app's styles. */
function ConfirmDialog({ question, onAnswer }: { question: string; onAnswer: (ok: boolean) => void }) {
    const titleId = useId();
    const continueRef = useRef<HTMLButtonElement>(null);
    useEffect(() => {
        continueRef.current?.focus();
    }, []);
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" data-ar-part="confirm" onClick={() => onAnswer(false)}>
            <div
                role="alertdialog"
                aria-modal="true"
                aria-labelledby={titleId}
                className="w-full max-w-md space-y-4 rounded-lg border bg-background p-6 shadow-lg"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                    if (e.key === "Escape") onAnswer(false);
                }}
            >
                <div className="space-y-2">
                    <h2 id={titleId} className="text-lg font-semibold">
                        {question}
                    </h2>
                    <p className="text-sm text-muted-foreground">Choose Continue to go ahead.</p>
                </div>
                <div className="flex justify-end gap-2">
                    <Button type="button" variant="outline" onClick={() => onAnswer(false)}>
                        Not yet
                    </Button>
                    <Button ref={continueRef} type="button" onClick={() => onAnswer(true)}>
                        Continue
                    </Button>
                </div>
            </div>
        </div>
    );
}

/**
 * One AgentRuntime App screen: renders it, runs its event steps (server steps through the client), shows
 * messages, moves between screens and keeps field and picked-row values.
 *
 * ```tsx
 * <AgentRuntimeApp app="app_…" view="orders" />
 * ```
 */
function ConsoleApp({
    className,
    style,
    theme,
    colorScheme,
    components,
    showMessages = true,
    messageDurationMs = 6000,
    showRunStatus = true,
    frame = true,
    loadingFallback,
    errorFallback,
    ...options
}: AgentRuntimeConsoleAppProps) {
    const providerValue = useOptionalAgentRuntime();
    const app = useAgentRuntimeApp(options);
    const { message, dismissMessage } = app;
    useEffect(() => {
        if (!message || messageDurationMs <= 0 || message.tone === "warning" || message.tone === "error") return;
        const timer = setTimeout(dismissMessage, messageDurationMs);
        return () => clearTimeout(timer);
    }, [message, messageDurationMs, dismissMessage]);
    const registry = providerValue?.components || components ? { ...providerValue?.components, ...components } : undefined;
    const render = app.render;
    const notice = render?.interaction ? interactionNotice(render.interaction.mode, render.interaction.reason) : null;

    let body: ReactNode;
    if (app.status === "loading") {
        body = loadingFallback ?? <LoadingState />;
    } else if (app.status === "no-view") {
        body = <p className="py-10 text-center text-sm text-muted-foreground">This app has no screens yet.</p>;
    } else if (app.status === "error" || !render) {
        body = errorFallback ? (
            errorFallback(app.error, app.refresh)
        ) : (
            <div className="flex flex-col items-center gap-3 px-4 py-10 text-center" role="alert" data-ar-part="load-error">
                <AlertIcon className="h-6 w-6 text-destructive" />
                <p className="font-medium">Unable to load this screen</p>
                <p className="text-sm text-muted-foreground">{loadErrorMessage(app.error)}</p>
                <Button type="button" size="sm" onClick={app.refresh}>
                    Retry
                </Button>
            </div>
        );
    } else {
        const empty = Array.isArray(render.tree?.children) && render.tree.children.length === 0;
        body = (
            <section
                data-ar-part="screen"
                className={cn("relative transition-opacity", frame && "rounded-lg border bg-card p-4 shadow-sm sm:p-6", app.isFetching && "opacity-80")}
                aria-busy={app.isFetching || undefined}
                aria-label={app.navigation.find((n) => n.view_id === app.viewId)?.label || app.viewId}
            >
                {render.tree && !empty && app.rendererProps ? (
                    <SurfaceRenderer {...app.rendererProps} components={registry} />
                ) : (
                    <div className="py-10 text-center text-sm text-muted-foreground">This screen is empty.</div>
                )}
            </section>
        );
    }

    return (
        <AppRoot
            theme={theme ?? providerValue?.theme}
            colorScheme={colorScheme ?? providerValue?.colorScheme}
            className={className}
            style={style}
            data-ar-app={options.app}
            data-ar-view={app.viewId}
        >
            <div className="flex w-full flex-col gap-4">
                {app.navigation.length > 1 ? (
                    <nav className="-mb-px flex gap-1 overflow-x-auto border-b" aria-label="App screens" data-ar-part="nav">
                        {app.navigation.map((entry) => {
                            const active = entry.view_id === app.viewId;
                            return (
                                <button
                                    key={entry.view_id}
                                    type="button"
                                    aria-current={active ? "page" : undefined}
                                    data-ar-part="tab"
                                    className={cn(
                                        "whitespace-nowrap border-b-2 px-3 py-2 text-sm transition-colors",
                                        active ? "border-primary font-medium text-foreground" : "border-transparent text-muted-foreground hover:text-foreground",
                                    )}
                                    onClick={() => app.navigate(entry.view_id)}
                                >
                                    {entry.label ?? entry.view_id}
                                </button>
                            );
                        })}
                    </nav>
                ) : null}

                {showRunStatus && app.context.runId ? (
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border bg-muted/40 px-3 py-2 text-sm" data-ar-part="run">
                        <span className="text-muted-foreground">Run</span>
                        <span className="font-mono text-xs">{app.context.runId.slice(0, 8)}</span>
                        <span className="rounded-full bg-secondary px-2 py-0.5 text-xs font-medium">{app.runStatus || "running"}</span>
                        <Button type="button" size="sm" variant="ghost" className="ml-auto h-7 text-xs" onClick={app.startOver}>
                            <CloseIcon className="mr-1 h-3 w-3" />
                            Start over
                        </Button>
                    </div>
                ) : null}

                {showMessages && app.message ? (
                    // Sticky, so a message from a button at the bottom of a long screen shows where the user is, and
                    // no taller than nothing, so the screen doesn't jump under the pointer when a message comes or goes.
                    // Hosts with their own sticky header move it with `[data-ar-part="message-bar"] { top: … }`.
                    <div className="pointer-events-none sticky top-2 z-10 -my-2 h-0" data-ar-part="message-bar">
                        <div className="pointer-events-auto rounded-md bg-background shadow-md">
                            <MessageBanner message={app.message} onDismiss={app.dismissMessage} />
                        </div>
                    </div>
                ) : null}

                {notice ? (
                    <div className="flex items-start gap-2 rounded-md border bg-muted/40 px-3 py-2 text-sm text-muted-foreground" data-ar-part="notice">
                        <InfoIcon className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{notice}</span>
                    </div>
                ) : null}

                {app.status === "ready" && app.error ? (
                    <div role="alert" className="flex items-start gap-2 rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-sm" data-ar-part="refresh-error">
                        <AlertIcon className="mt-0.5 h-4 w-4 shrink-0" />
                        <span className="flex-1">Couldn't refresh this screen. {loadErrorMessage(app.error)}</span>
                        <button type="button" className="font-medium underline-offset-4 hover:underline" onClick={app.refresh}>
                            Retry
                        </button>
                    </div>
                ) : null}

                {body}
            </div>

            {app.pendingConfirm ? <ConfirmDialog question={app.pendingConfirm.question} onAnswer={app.answerConfirm} /> : null}
        </AppRoot>
    );
}

/**
 * An App on a page.
 *
 * - With `publishableKey` and `appId`: a read-only screen for signed-out visitors through the public embed API
 *   (see `EmbeddedAppProps`).
 * - With `app` (inside `<AgentRuntimeProvider>`): the full, signed-in host.
 */
export type AgentRuntimeAppProps = EmbeddedAppProps | AgentRuntimeConsoleAppProps;

export function AgentRuntimeApp(props: AgentRuntimeAppProps) {
    if ("publishableKey" in props && props.publishableKey !== undefined) return <EmbeddedApp {...(props as EmbeddedAppProps)} />;
    return <ConsoleApp {...(props as AgentRuntimeConsoleAppProps)} />;
}
