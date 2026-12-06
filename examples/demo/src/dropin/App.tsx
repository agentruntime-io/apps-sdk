import { useState } from "react";
import { AgentRuntimeApp, AgentRuntimeProvider, type AppTheme, type ColorScheme, type PrimitiveProps, type RunContext } from "@agentruntime-labs/apps-react";
import { ExampleNav, ServerLog } from "../shared/ExampleNav";
import { SAMPLE_APP_ID, useDemoTransport } from "../shared/transport";

/**
 * A custom primitive added through the registry: a 1–5 rating that behaves like any other field. Custom primitives
 * are host content: the package's CSS leaves them alone and the host page's CSS applies, like to any of its own
 * components (this page's `button { padding: 20px }` included). So it styles itself fully, with the app's theme
 * variables, which it inherits from the app root.
 */
function Rating({ props, value, setValue, disabled }: PrimitiveProps) {
    const current = typeof value === "number" ? value : 0;
    const label = String(props.label ?? "Rating");
    return (
        <div style={{ display: "grid", gap: 8 }}>
            <div style={{ fontSize: "0.875rem", fontWeight: 500 }}>{label}</div>
            <div style={{ display: "flex", gap: 4 }} role="radiogroup" aria-label={label}>
                {[1, 2, 3, 4, 5].map((n) => (
                    <button
                        key={n}
                        type="button"
                        role="radio"
                        aria-checked={current === n}
                        disabled={disabled}
                        onClick={() => setValue(n)}
                        style={{
                            width: 32,
                            height: 32,
                            padding: 0,
                            borderRadius: "calc(var(--ar-radius) - 2px)",
                            border: "1px solid hsl(var(--ar-border))",
                            fontSize: "0.875rem",
                            background: n <= current ? "hsl(var(--ar-primary))" : "hsl(var(--ar-background))",
                            color: n <= current ? "hsl(var(--ar-primary-foreground))" : "inherit",
                        }}
                    >
                        {n}
                    </button>
                ))}
            </div>
        </div>
    );
}

const themes: Record<string, AppTheme | undefined> = {
    Console: undefined,
    Violet: { primary: "262 83% 58%", primaryForeground: "0 0% 100%", ring: "262 83% 58%", radius: "0.9rem" },
    Forest: { primary: "152 62% 30%", primaryForeground: "0 0% 100%", ring: "152 62% 30%", radius: "0.25rem", fontFamily: "system-ui, sans-serif" },
};

export function App() {
    const { transport, log, push } = useDemoTransport();
    const [scheme, setScheme] = useState<ColorScheme>("light");
    const [themeName, setThemeName] = useState("Console");
    const [run, setRun] = useState<RunContext>({});
    const [opened, setOpened] = useState<string[]>([]);

    return (
        <>
        <ExampleNav current="/dropin.html" />
        <div style={{ maxWidth: 1200, margin: "0 auto", padding: 24 }}>
            <header style={{ marginBottom: 24 }}>
                <h1 style={{ margin: 0 }}>Acme Commerce · Support</h1>
                <p style={{ margin: "4px 0 0" }}>
                    The host page's own styles: serif font, red dashed buttons, red table borders and a red <code>--primary</code>. None of it
                    should reach the embedded app.
                </p>
                <button type="button" style={{ marginTop: 12 }}>
                    A host-page button
                </button>
            </header>

            <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "flex-start" }}>
                <main style={{ flex: "999 1 560px", minWidth: 0 }}>
                    <AgentRuntimeProvider transport={transport} components={{ Rating }}>
                        <AgentRuntimeApp
                            app={SAMPLE_APP_ID}
                            navigation="app"
                            colorScheme={scheme}
                            theme={themes[themeName]}
                            refreshIntervalMs={1500}
                            onRunChange={setRun}
                            onNavigate={(view) => push(`navigate → ${view}`)}
                            onMessage={(m) => push(`message (${m.tone}): ${m.text}`)}
                            openUrl={(url) => {
                                setOpened((prev) => [url, ...prev]);
                                push(`open_url ${url}`);
                            }}
                        />
                    </AgentRuntimeProvider>
                </main>

                <aside style={{ flex: "1 1 320px", fontFamily: "ui-monospace, monospace", fontSize: 12 }}>
                    <fieldset style={{ marginBottom: 12 }}>
                        <legend>Look</legend>
                        {(["light", "dark", "system"] as const).map((value) => (
                            <label key={value} style={{ marginRight: 12 }}>
                                <input type="radio" name="scheme" checked={scheme === value} onChange={() => setScheme(value)} /> {value}
                            </label>
                        ))}
                        <div style={{ marginTop: 8 }}>
                            Theme{" "}
                            <select value={themeName} onChange={(e) => setThemeName(e.target.value)}>
                                {Object.keys(themes).map((name) => (
                                    <option key={name}>{name}</option>
                                ))}
                            </select>
                        </div>
                    </fieldset>
                    <p>Attached run: {run.runId ?? "none"}</p>
                    <p>Links opened (http/https only): {opened.length ? opened.join(", ") : "none"}</p>
                    <ServerLog log={log} />
                </aside>
            </div>
        </div>
        </>
    );
}
