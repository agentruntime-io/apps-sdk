import { useState } from "react";
import { AgentRuntimeApp } from "@agentruntime-labs/apps-react";
import { ExampleNav } from "../shared/ExampleNav";

/**
 * A read-only App for signed-out visitors, through the public embed API. The key is a publishable key (`ar_pk_…`),
 * which is safe in a page: it opens only what the app's owner shares with visitors, and only on the sites the owner
 * allowed. Set it in .env.local (see .env.example); this page needs a real app with embedding turned on, and
 * this dev server's address (http://localhost:5199) in the app's allowed sites.
 */
const KEY = import.meta.env.VITE_AR_EMBED_KEY ?? "";
const APP_ID = import.meta.env.VITE_AR_EMBED_APP_ID ?? "";
const VIEW_ID = import.meta.env.VITE_AR_EMBED_VIEW_ID || undefined;
const API_URL = import.meta.env.VITE_AR_EMBED_API_URL || undefined;

export function App() {
    const [search, setSearch] = useState("");

    return (
        <>
            <ExampleNav current="/embed.html" />
            <main style={{ maxWidth: 760, margin: "0 auto", padding: 24 }}>
                <h1 style={{ fontSize: 22, margin: "0 0 4px" }}>Embed: signed-out visitors</h1>
                <p style={{ margin: "0 0 16px", color: "#4b5563", fontSize: 14 }}>
                    Read-only. Buttons and fields are switched off; the text box below is this page's own, and is sent to the app as the
                    input <code>q</code> (a screen can use it in a query).
                </p>
                {KEY && APP_ID ? (
                    <>
                        <input
                            aria-label="Search"
                            placeholder="Type to change the input q"
                            value={search}
                            onChange={(e) => setSearch(e.target.value)}
                            style={{ width: "100%", boxSizing: "border-box", padding: 8, marginBottom: 16, border: "1px solid #d1d5db", borderRadius: 6 }}
                        />
                        <AgentRuntimeApp publishableKey={KEY} appId={APP_ID} view={VIEW_ID} baseUrl={API_URL} inputs={search ? { q: search } : {}} />
                    </>
                ) : (
                    <p role="status" style={{ padding: 16, background: "#fff7ed", border: "1px solid #fed7aa", borderRadius: 6, fontSize: 14 }}>
                        Set <code>VITE_AR_EMBED_KEY</code> and <code>VITE_AR_EMBED_APP_ID</code> in <code>examples/demo/.env.local</code> and restart the dev
                        server (see <code>.env.example</code>).
                    </p>
                )}
            </main>
        </>
    );
}
