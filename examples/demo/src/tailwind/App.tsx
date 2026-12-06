import { useState } from "react";
import { AgentRuntimeApp, AgentRuntimeProvider, type ColorScheme, type PrimitiveProps } from "@agentruntime-labs/apps-react";
import { ExampleNav, ServerLog } from "../shared/ExampleNav";
import { SAMPLE_APP_ID, useDemoTransport } from "../shared/transport";
import overrides from "./tailwind.css?raw";

/** The sample app's custom "Rating" kind, in this page's Tailwind; it reads the app's --ar-* colours. */
function Rating({ props, value, setValue, disabled }: PrimitiveProps) {
    const label = String(props.label ?? "Rating");
    return (
        <div className="grid gap-2">
            <span className="text-sm font-medium">{label}</span>
            <div className="flex gap-1.5" role="radiogroup" aria-label={label}>
                {[1, 2, 3, 4, 5].map((n) => (
                    <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={value === n}
                        disabled={disabled}
                        onClick={() => setValue(n)}
                        className={`size-9 rounded-full text-sm font-semibold transition ${
                            typeof value === "number" && n <= value
                                ? "bg-[hsl(var(--ar-primary))] text-[hsl(var(--ar-primary-foreground))]"
                                : "bg-stone-500/10 hover:bg-stone-500/20"
                        }`}
                    >
                        {n}
                    </button>
                ))}
            </div>
        </div>
    );
}

export function App() {
    const { transport, log, push } = useDemoTransport();
    const [scheme, setScheme] = useState<ColorScheme>("light");

    return (
        <div className={scheme === "dark" ? "min-h-screen bg-stone-950 text-stone-100" : "min-h-screen bg-stone-100 text-stone-900"}>
            <ExampleNav current="/tailwind.html" />
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 *:min-w-0 lg:grid-cols-[1fr_380px]">
                <header className="lg:col-span-2">
                    <h1 className="text-2xl font-bold tracking-tight">Tailwind overrides</h1>
                    <p className="text-sm opacity-70">
                        Only built-in components. The look comes from this project's Tailwind CSS: the app's <code>--ar-*</code> tokens set from its palette, and{" "}
                        <code>@apply</code> on the <code>data-ar-kind</code> / <code>data-ar-part</code> hooks.
                    </p>
                    <div className="mt-3 flex gap-2">
                        {(["light", "dark"] as const).map((value) => (
                            <button
                                key={value}
                                type="button"
                                onClick={() => setScheme(value)}
                                className={`rounded-full px-3 py-1 text-sm ${scheme === value ? "bg-orange-500 text-white" : "bg-stone-500/10"}`}
                            >
                                {value}
                            </button>
                        ))}
                    </div>
                </header>

                <AgentRuntimeProvider transport={transport} colorScheme={scheme} components={{ Rating }}>
                    <AgentRuntimeApp
                        app={SAMPLE_APP_ID}
                        navigation="app"
                        refreshIntervalMs={1500}
                        className="rounded-3xl p-2"
                        onNavigate={(view) => push(`navigate → ${view}`)}
                        onMessage={(m) => push(`message (${m.tone}): ${m.text}`)}
                        openUrl={(url) => push(`open_url ${url}`)}
                    />
                </AgentRuntimeProvider>

                <div className="grid min-w-0 grid-cols-1 content-start gap-4">
                    <details open className="rounded-xl bg-stone-500/5 p-4">
                        <summary className="cursor-pointer text-sm font-semibold">The CSS this page adds</summary>
                        <pre className="mt-3 max-h-96 overflow-auto text-xs leading-relaxed">{overrides}</pre>
                    </details>
                    <ServerLog log={log} />
                </div>
            </div>
        </div>
    );
}
