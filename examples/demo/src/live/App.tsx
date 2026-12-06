import { useEffect, useMemo, useState, type FormEvent } from "react";
import { AgentRuntimeApp, AgentRuntimeProvider, createConsoleTransport, type AgentRuntimeError, type Transport } from "@agentruntime-labs/apps-react";
import { ExampleNav } from "../shared/ExampleNav";

/** What the dev-server proxy (live-api.ts) says about its settings. Never the key itself. */
type ProxyInfo = {
    apiUrl: string;
    keyConfigured: boolean;
    actionsAllowed: boolean;
    tenantConfigured: boolean;
    projectConfigured: boolean;
    appId: string;
    viewId: string;
};

type CallLog = { at: string; call: string; outcome: string; ok: boolean };

/** The Console transport pointed at the local proxy, with each call logged for the side panel. */
function useLiveTransport() {
    const [calls, setCalls] = useState<CallLog[]>([]);
    const transport = useMemo((): Transport => {
        // No getToken: the proxy adds the API key on the server side.
        const inner = createConsoleTransport({ baseUrl: "/ar-api" });
        const logged = <T,>(call: string, run: () => Promise<T>, describe: (result: T) => string) => {
            const started = performance.now();
            const add = (outcome: string, ok: boolean) =>
                setCalls((prev) => [{ at: new Date().toLocaleTimeString(), call, outcome: `${outcome} · ${Math.round(performance.now() - started)} ms`, ok }, ...prev].slice(0, 40));
            return run().then(
                (result) => {
                    add(describe(result), true);
                    return result;
                },
                (err: AgentRuntimeError) => {
                    // Cancelled calls (a newer request replaced them, or StrictMode's dev double-run) aren't worth a line.
                    if (err.code !== "aborted") add(`${err.status ?? ""} ${err.code ?? err.name}: ${err.message}`.trim(), false);
                    throw err;
                },
            );
        };
        return {
            kind: "live",
            render: (params) =>
                logged(`render ${params.viewId}${params.context?.runId ? ` (run ${params.context.runId.slice(0, 8)})` : ""}`, () => inner.render(params), (r) => `${r.mode ?? "?"}, ${r.interaction?.mode ?? "?"}`),
            action: (params) =>
                logged(`action ${params.componentId}.${params.event} ${params.step.type}`, () => inner.action(params), (r) => (r.run_id ? `run ${String(r.run_id)}` : "done")),
            getApp: (params) => logged(`app ${params.appId}`, () => inner.getApp!(params), (app) => `${app.name}, ${app.navigation.length} screens`),
        };
    }, []);
    return { transport, calls };
}

function readQuery() {
    const params = new URLSearchParams(window.location.search);
    return { app: params.get("app") ?? "", view: params.get("view") ?? "" };
}

/** A run to attach, with Console's own parameter names, so the query of a Console app address can be pasted here. */
function readRunQuery() {
    const params = new URLSearchParams(window.location.search);
    const value = (name: string) => params.get(name)?.trim() || undefined;
    return { runId: value("run_id"), taskId: value("task_id"), workflowRef: value("workflow_ref") };
}

function SetupSteps({ info }: { info: ProxyInfo | null }) {
    return (
        <ol className="grid list-decimal gap-2 pl-5 text-sm text-slate-700">
            <li>
                In Console, open the workspace and project that hold the app, then <b>Settings → API keys</b> and create a key. Scope{" "}
                <code>workflow:read</code> to look only; add <code>workflow:run</code> (preset “Run workflows”) to press buttons.
            </li>
            <li>
                Copy <code>examples/demo/.env.example</code> to <code>examples/demo/.env.local</code> and put the key in <code>AR_API_KEY</code>. That file is
                ignored by git, and the key stays in the dev server: this page never sees it.
            </li>
            <li>Restart the dev server, then reload this page.</li>
            {info && !info.keyConfigured ? <li className="font-medium text-amber-700">No key yet: the dev server didn't find AR_API_KEY.</li> : null}
        </ol>
    );
}

export function App() {
    const { transport, calls } = useLiveTransport();
    const [info, setInfo] = useState<ProxyInfo | null>(null);
    const [infoError, setInfoError] = useState("");
    const [{ app, view }, setTarget] = useState(readQuery);
    const [draft, setDraft] = useState({ app, view });
    // Only from the page address; opening another app below drops it.
    const [run, setRun] = useState(readRunQuery);

    useEffect(() => {
        fetch("/ar-api/__info")
            .then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${r.status}`))))
            .then((next: ProxyInfo) => {
                setInfo(next);
                if (!readQuery().app && next.appId) {
                    setTarget({ app: next.appId, view: next.viewId });
                    setDraft({ app: next.appId, view: next.viewId });
                }
            })
            .catch(() => setInfoError("The /ar-api proxy isn't running. Start this page with the dev server (pnpm run demo), not from a static build."));
    }, []);

    const open = (event: FormEvent) => {
        event.preventDefault();
        const next = { app: draft.app.trim(), view: draft.view.trim() };
        const params = new URLSearchParams();
        if (next.app) params.set("app", next.app);
        if (next.view) params.set("view", next.view);
        window.history.replaceState(null, "", `?${params.toString()}`);
        setRun({ runId: undefined, taskId: undefined, workflowRef: undefined });
        setTarget(next);
    };

    return (
        <div className="min-h-screen bg-slate-50 text-slate-900">
            <ExampleNav current="/live.html" />
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 *:min-w-0 lg:grid-cols-[1fr_360px]">
                <header className="grid gap-3 lg:col-span-2">
                    <div>
                        <h1 className="text-2xl font-semibold">Live: your own app</h1>
                        <p className="text-sm text-slate-500">
                            The drop-in component against the real API, through the dev server's <code>/ar-api</code> proxy, which adds your API key.
                        </p>
                    </div>
                    {infoError ? <p className="rounded-lg bg-rose-50 p-3 text-sm text-rose-800">{infoError}</p> : null}
                    {info ? (
                        <div className="flex flex-wrap gap-2 text-xs">
                            <span className="rounded-full bg-white px-3 py-1 ring-1 ring-slate-200">API: {info.apiUrl}</span>
                            <span className={`rounded-full px-3 py-1 ${info.keyConfigured ? "bg-emerald-100 text-emerald-900" : "bg-amber-100 text-amber-900"}`}>
                                {info.keyConfigured ? "API key set" : "No API key"}
                            </span>
                            <span className={`rounded-full px-3 py-1 ${info.actionsAllowed ? "bg-rose-100 text-rose-900" : "bg-slate-200 text-slate-700"}`}>
                                {info.actionsAllowed ? "Buttons run real workflows" : "Read-only: buttons are blocked"}
                            </span>
                            {info.tenantConfigured ? <span className="rounded-full bg-white px-3 py-1 ring-1 ring-slate-200">Workspace header set</span> : null}
                        </div>
                    ) : null}
                    <form onSubmit={open} className="flex flex-wrap items-end gap-2">
                        <label className="grid gap-1 text-xs font-medium text-slate-600">
                            App id
                            <input
                                className="w-80 rounded-lg bg-white px-3 py-2 font-mono text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                placeholder="c86bba58-…"
                                value={draft.app}
                                onChange={(e) => setDraft((d) => ({ ...d, app: e.target.value }))}
                            />
                        </label>
                        <label className="grid gap-1 text-xs font-medium text-slate-600">
                            Screen (optional)
                            <input
                                className="w-40 rounded-lg bg-white px-3 py-2 font-mono text-sm ring-1 ring-slate-300 focus:ring-2 focus:ring-indigo-500 focus:outline-none"
                                placeholder="default"
                                value={draft.view}
                                onChange={(e) => setDraft((d) => ({ ...d, view: e.target.value }))}
                            />
                        </label>
                        <button type="submit" className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-medium text-white">
                            Open
                        </button>
                    </form>
                </header>

                <main className="min-w-0">
                    {!info?.keyConfigured ? (
                        <section className="grid gap-3 rounded-2xl bg-white p-6 shadow-sm ring-1 ring-slate-200">
                            <h2 className="font-semibold">Connect your workspace</h2>
                            <SetupSteps info={info} />
                        </section>
                    ) : !app ? (
                        <p className="rounded-2xl bg-white p-6 text-sm text-slate-500 ring-1 ring-slate-200">
                            Enter an app id: the part after <code>/apps/</code> in the app's Console address.
                        </p>
                    ) : (
                        <AgentRuntimeProvider transport={transport}>
                            <AgentRuntimeApp key={`${app}/${view}`} app={app} view={view || undefined} {...run} navigation="app" refreshIntervalMs={3000} />
                        </AgentRuntimeProvider>
                    )}
                </main>

                <aside className="min-w-0 font-mono text-xs">
                    <h2 className="mb-2 text-sm font-semibold">Calls through the proxy</h2>
                    {calls.length === 0 ? <p className="text-slate-400">None yet.</p> : null}
                    <ol className="grid gap-1.5">
                        {calls.map((entry, i) => (
                            <li key={`${entry.at}-${i}`} className={`rounded-md px-2 py-1 break-all ${entry.ok ? "bg-white ring-1 ring-slate-200" : "bg-rose-50 text-rose-900"}`}>
                                <span className="text-slate-400">{entry.at}</span> {entry.call} → {entry.outcome}
                            </li>
                        ))}
                    </ol>
                </aside>
            </div>
        </div>
    );
}
