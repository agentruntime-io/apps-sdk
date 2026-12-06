import { AgentRuntimeProvider, loadErrorMessage, useAgentRuntimeApp } from "@agentruntime-labs/apps-react";
import { ExampleNav, ServerLog } from "../shared/ExampleNav";
import { SAMPLE_APP_ID, useDemoTransport } from "../shared/transport";
import { Node } from "./Renderer";

/** Only the hook: this page draws the screen, the messages and the confirm question itself. */
function SupportDesk({ push }: { push: (text: string) => void }) {
    const app = useAgentRuntimeApp({
        app: SAMPLE_APP_ID,
        navigation: "app",
        refreshIntervalMs: 1500,
        onNavigate: (view) => push(`navigate → ${view}`),
        openUrl: (url) => push(`open_url ${url}`),
        // The question as the browser's own dialog: the simplest custom confirm.
        confirm: (question) => window.confirm(question),
    });

    return (
        <div className="grid content-start gap-4">
            <div className="flex flex-wrap items-center gap-2">
                {app.navigation.map((entry) => (
                    <button
                        key={entry.view_id}
                        type="button"
                        onClick={() => app.navigate(entry.view_id)}
                        className={`rounded-full px-4 py-1.5 text-sm ${entry.view_id === app.viewId ? "bg-teal-700 text-white" : "bg-white text-zinc-700 ring-1 ring-zinc-300"}`}
                    >
                        {entry.label}
                    </button>
                ))}
                {app.context.runId ? (
                    <span className="ml-auto text-xs text-zinc-500">
                        run {app.context.runId.slice(0, 8)}: {app.runStatus || "running"} ·{" "}
                        <button type="button" className="underline" onClick={app.startOver}>
                            start over
                        </button>
                    </span>
                ) : null}
            </div>

            {app.message ? (
                <div role="status" className={`flex justify-between rounded-xl px-4 py-3 text-sm ${app.message.tone === "error" || app.message.tone === "warning" ? "bg-amber-100 text-amber-900" : "bg-teal-100 text-teal-900"}`}>
                    {app.message.text}
                    <button type="button" onClick={app.dismissMessage} aria-label="Dismiss">
                        ×
                    </button>
                </div>
            ) : null}

            <section className="rounded-2xl bg-white p-6 shadow-sm ring-1 ring-zinc-200">
                {app.status === "loading" ? <p className="text-sm text-zinc-500">Loading…</p> : null}
                {app.status === "error" ? <p className="text-sm text-rose-700">{loadErrorMessage(app.error)}</p> : null}
                {app.status === "ready" && app.render ? <Node node={app.render.tree} ctx={app} /> : null}
            </section>
        </div>
    );
}

export function App() {
    const { transport, log, push } = useDemoTransport();
    return (
        <div className="min-h-screen bg-zinc-100 text-zinc-900">
            <ExampleNav current="/fully-headless.html" />
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 *:min-w-0 lg:grid-cols-[1fr_340px]">
                <header className="lg:col-span-2">
                    <h1 className="text-2xl font-semibold">Fully headless</h1>
                    <p className="text-sm text-zinc-500">
                        No package components or stylesheet on this page: <code>useAgentRuntimeApp</code> gives the screen tree, values and handlers, and{" "}
                        <code>Renderer.tsx</code> draws it with this page's Tailwind.
                    </p>
                </header>
                <AgentRuntimeProvider transport={transport}>
                    <SupportDesk push={push} />
                </AgentRuntimeProvider>
                <ServerLog log={log} />
            </div>
        </div>
    );
}
