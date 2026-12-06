import { useEffect, useState } from "react";
import {
    AgentRuntimeProvider,
    AppRoot,
    HostStyled,
    SurfaceRenderer,
    loadErrorMessage,
    useAgentRuntimeApp,
    type AppMessage,
    type PrimitiveProps,
} from "@agentruntime-labs/apps-react";
import { ExampleNav, ServerLog } from "../shared/ExampleNav";
import { SAMPLE_APP_ID, useDemoTransport } from "../shared/transport";

const toneClass: Record<AppMessage["tone"], string> = {
    success: "bg-emerald-600",
    info: "bg-sky-600",
    warning: "bg-amber-500",
    error: "bg-rose-600",
};

/** The app's custom "Rating" kind, in this page's Tailwind. Registry components work with the bare renderer too. */
function Rating({ props, value, setValue, disabled }: PrimitiveProps) {
    return (
        <div className="grid gap-2">
            <span className="text-sm font-medium">{String(props.label ?? "Rating")}</span>
            <div className="flex gap-1" role="radiogroup" aria-label={String(props.label ?? "Rating")}>
                {[1, 2, 3, 4, 5].map((n) => (
                    <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={value === n}
                        disabled={disabled}
                        onClick={() => setValue(n)}
                        className={`size-9 rounded-full text-sm font-medium ring-1 ${typeof value === "number" && n <= value ? "bg-indigo-600 text-white ring-indigo-600" : "bg-white ring-slate-300 hover:ring-indigo-400"}`}
                    >
                        {n}
                    </button>
                ))}
            </div>
        </div>
    );
}

/** Your own chrome around the app's screen: header, tabs, run pill, toasts and dialog are this page's markup. */
function SupportDesk({ push }: { push: (text: string) => void }) {
    const [toasts, setToasts] = useState<(AppMessage & { id: number })[]>([]);
    const app = useAgentRuntimeApp({
        app: SAMPLE_APP_ID,
        navigation: "app",
        refreshIntervalMs: 1500,
        onMessage: (message) => setToasts((prev) => [...prev, { ...message, id: Date.now() }]),
        onNavigate: (view) => push(`navigate → ${view}`),
        openUrl: (url) => push(`open_url ${url}`),
    });

    // Toasts replace the built-in banner; drop each after a few seconds.
    useEffect(() => {
        if (toasts.length === 0) return;
        const timer = setTimeout(() => setToasts((prev) => prev.slice(1)), 3500);
        return () => clearTimeout(timer);
    }, [toasts]);

    return (
        <div className="grid grid-cols-1 gap-4 *:min-w-0">
            <header className="flex flex-wrap items-end justify-between gap-3">
                <div>
                    <p className="text-xs font-medium tracking-wider text-indigo-600 uppercase">Your product</p>
                    <h1 className="text-2xl font-semibold">{app.appInfo?.name ?? "…"}</h1>
                    <p className="text-sm text-slate-500">{app.appInfo?.description}</p>
                </div>
                {app.context.runId ? (
                    <div className="flex items-center gap-2 rounded-full bg-white px-3 py-1 text-sm shadow-sm ring-1 ring-slate-200">
                        <span className={`size-2 rounded-full ${app.runStatus === "completed" ? "bg-emerald-500" : "animate-pulse bg-amber-400"}`} />
                        Run {app.context.runId.slice(0, 8)} · {app.runStatus || "running"}
                        <button type="button" className="text-slate-500 hover:text-slate-900" onClick={app.startOver}>
                            Start over
                        </button>
                    </div>
                ) : null}
            </header>

            <nav className="flex gap-1 rounded-xl bg-slate-200/60 p-1" aria-label="Screens">
                {app.navigation.map((entry) => (
                    <button
                        key={entry.view_id}
                        type="button"
                        onClick={() => app.navigate(entry.view_id)}
                        aria-current={entry.view_id === app.viewId ? "page" : undefined}
                        className={`flex-1 rounded-lg px-3 py-1.5 text-sm font-medium ${entry.view_id === app.viewId ? "bg-white shadow-sm" : "text-slate-600 hover:text-slate-900"}`}
                    >
                        {entry.label}
                    </button>
                ))}
            </nav>

            {app.status === "loading" ? <div className="h-64 animate-pulse rounded-2xl bg-slate-200" /> : null}
            {app.status === "error" ? (
                <div className="rounded-2xl bg-rose-50 p-6 text-rose-800">
                    {loadErrorMessage(app.error)}{" "}
                    <button type="button" className="font-semibold underline" onClick={app.refresh}>
                        Try again
                    </button>
                </div>
            ) : null}
            {app.status === "ready" && app.rendererProps ? (
                // Only the screen is the library's: AppRoot scopes its styles, SurfaceRenderer draws the tree.
                <AppRoot className="rounded-2xl p-6 shadow-sm ring-1 ring-slate-200" theme={{ primary: "243 75% 59%", radius: "0.75rem", fontFamily: "inherit" }}>
                    <SurfaceRenderer {...app.rendererProps} components={{ Rating }} />
                    <HostStyled>
                        <p className="mt-6 rounded-lg bg-indigo-50 p-3 text-xs text-indigo-900">
                            This note is this page's markup inside the app root. Wrapped in <code>&lt;HostStyled&gt;</code>, it keeps the page's Tailwind
                            styles.
                        </p>
                    </HostStyled>
                </AppRoot>
            ) : null}

            {app.pendingConfirm ? (
                <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/40 p-4 backdrop-blur-sm">
                    <div role="alertdialog" aria-modal="true" className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl">
                        <h2 className="text-lg font-semibold">{app.pendingConfirm.question}</h2>
                        <p className="mt-1 text-sm text-slate-500">This page's own dialog, fed by the hook.</p>
                        <div className="mt-6 flex justify-end gap-2">
                            <button type="button" className="rounded-lg px-4 py-2 text-sm hover:bg-slate-100" onClick={() => app.answerConfirm(false)}>
                                Cancel
                            </button>
                            <button type="button" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white" onClick={() => app.answerConfirm(true)}>
                                Yes, go ahead
                            </button>
                        </div>
                    </div>
                </div>
            ) : null}

            <div className="fixed right-4 bottom-4 z-50 grid gap-2" aria-live="polite">
                {toasts.map((toast) => (
                    <div key={toast.id} role="status" className={`rounded-xl px-4 py-3 text-sm text-white shadow-lg ${toneClass[toast.tone]}`}>
                        {toast.text}
                    </div>
                ))}
            </div>
        </div>
    );
}

export function App() {
    const { transport, log, push } = useDemoTransport();
    return (
        <div className="min-h-screen bg-slate-100 text-slate-900">
            <ExampleNav current="/headless.html" />
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 *:min-w-0 lg:grid-cols-[1fr_340px]">
                <AgentRuntimeProvider transport={transport}>
                    <SupportDesk push={push} />
                </AgentRuntimeProvider>
                <ServerLog log={log} />
            </div>
        </div>
    );
}
