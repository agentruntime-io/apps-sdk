import { useState } from "react";
import { AgentRuntimeApp, AgentRuntimeProvider, type AppTheme } from "@agentruntime-labs/apps-react";
import { ExampleNav, ServerLog } from "../shared/ExampleNav";
import { SAMPLE_APP_ID, useDemoTransport } from "../shared/transport";
import { shadcnPrimitives } from "./primitives";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, Label } from "./ui";

/** The built-ins that stay (layout, text, metrics, switches) take the project's look too: violet, 0.625rem radius. */
const matchingTheme: AppTheme = {
    background: "0 0% 100%",
    foreground: "240 10% 4%",
    card: "0 0% 100%",
    primary: "262 83% 58%",
    primaryForeground: "0 0% 100%",
    muted: "240 5% 96%",
    mutedForeground: "240 4% 46%",
    border: "240 6% 90%",
    input: "240 6% 90%",
    ring: "262 83% 58%",
    radius: "0.625rem",
    fontFamily: "ui-sans-serif, system-ui, sans-serif",
};

export function App() {
    const { transport, log, push } = useDemoTransport();
    const [useShadcn, setUseShadcn] = useState(true);

    return (
        <>
            <ExampleNav current="/shadcn.html" />
            <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 p-6 *:min-w-0 lg:grid-cols-[1fr_340px]">
                <header className="lg:col-span-2">
                    <h1 className="text-2xl font-semibold tracking-tight">Support desk</h1>
                    <p className="text-muted-foreground text-sm">
                        A Tailwind v4 + shadcn/ui project. The app's buttons, fields, dropdowns, tags and tables are this project's shadcn components,
                        through the component registry; the rest keep the built-in look, themed to match.
                    </p>
                    <Label className="mt-3 w-fit cursor-pointer">
                        <input type="checkbox" className="accent-primary size-4" checked={useShadcn} onChange={(e) => setUseShadcn(e.target.checked)} />
                        Use my shadcn components
                    </Label>
                </header>

                <Card className="py-4">
                    <CardContent className="px-4">
                        <AgentRuntimeProvider transport={transport} components={useShadcn ? shadcnPrimitives : undefined} theme={matchingTheme}>
                            <AgentRuntimeApp
                                app={SAMPLE_APP_ID}
                                navigation="app"
                                frame={false}
                                refreshIntervalMs={1500}
                                onNavigate={(view) => push(`navigate → ${view}`)}
                                onMessage={(m) => push(`message (${m.tone}): ${m.text}`)}
                                openUrl={(url) => push(`open_url ${url}`)}
                            />
                        </AgentRuntimeProvider>
                    </CardContent>
                </Card>

                <Card className="gap-3 py-4">
                    <CardHeader className="px-4">
                        <CardTitle>Mock server</CardTitle>
                        <CardDescription>Steps the app sent, with the screen's values.</CardDescription>
                    </CardHeader>
                    <CardContent className="px-4">
                        <ServerLog log={log} />
                    </CardContent>
                </Card>
            </div>
        </>
    );
}
