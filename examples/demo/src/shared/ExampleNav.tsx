import type { LogEntry } from "./transport";

export const EXAMPLES = [
    { href: "/dropin.html", title: "Drop-in", text: "<AgentRuntimeApp> as it comes, on a host page with hostile CSS" },
    { href: "/shadcn.html", title: "shadcn/ui", text: "Your own shadcn components for the app's buttons, fields and tables" },
    { href: "/tailwind.html", title: "Tailwind overrides", text: "The built-in look, restyled from your Tailwind CSS" },
    { href: "/headless.html", title: "Headless, own chrome", text: "The hook and the renderer, inside your own layout" },
    { href: "/fully-headless.html", title: "Fully headless", text: "The hook only: your own renderer, no package CSS" },
    { href: "/embed.html", title: "Embed (visitors)", text: "A read-only App for signed-out visitors, through the public embed API and a publishable key" },
    { href: "/live.html", title: "Live", text: "Your own app from the real API, through a dev-server proxy that holds your API key" },
] as const;

/** The bar linking the examples. Inline styles, so it looks the same on every page whatever its CSS. */
export function ExampleNav({ current }: { current: (typeof EXAMPLES)[number]["href"] }) {
    return (
        <nav
            aria-label="Examples"
            style={{ display: "flex", flexWrap: "wrap", gap: 6, padding: "10px 16px", background: "#111827", font: "13px/1.4 system-ui, sans-serif" }}
        >
            <a href="/" style={{ color: "#9ca3af", textDecoration: "none", padding: "4px 8px" }}>
                Examples
            </a>
            {EXAMPLES.map((example) => (
                <a
                    key={example.href}
                    href={example.href}
                    aria-current={example.href === current ? "page" : undefined}
                    style={{
                        color: example.href === current ? "#111827" : "#e5e7eb",
                        background: example.href === current ? "#e5e7eb" : "transparent",
                        borderRadius: 6,
                        textDecoration: "none",
                        padding: "4px 8px",
                    }}
                >
                    {example.title}
                </a>
            ))}
        </nav>
    );
}

/** What the mock server received, newest first. Inline styles, like the nav. */
export function ServerLog({ log }: { log: LogEntry[] }) {
    return (
        <aside style={{ font: "12px/1.5 ui-monospace, monospace", color: "inherit" }}>
            <h2 style={{ fontSize: 13, margin: "0 0 8px" }}>What the mock server received</h2>
            {log.length === 0 ? <p style={{ opacity: 0.6, margin: 0 }}>Nothing yet.</p> : null}
            <ol reversed style={{ paddingLeft: 20, margin: 0 }}>
                {log.map((entry, i) => (
                    <li key={`${entry.at}-${i}`} style={{ marginBottom: 4, wordBreak: "break-all" }}>
                        <span style={{ opacity: 0.6 }}>{entry.at}</span> {entry.text}
                    </li>
                ))}
            </ol>
        </aside>
    );
}
