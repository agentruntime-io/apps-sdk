import { useMemo, useState } from "react";
import { createMockTransport, type ActionParams, type Transport } from "@agentruntime-labs/apps-react";
import { sampleViews } from "./sampleApp";

export type LogEntry = { at: string; text: string };

export const SAMPLE_APP_ID = "app_support_desk";

/**
 * No backend: an in-memory transport serves the sample app, signs pickable rows like the server, answers server
 * steps with fake runs that finish after 4 seconds, and logs what it received.
 */
export function createDemoTransport(push: (text: string) => void): Transport {
    const startedAt = new Map<string, number>();
    const mock = createMockTransport({
        views: sampleViews,
        app: {
            name: "Support desk",
            description: "Orders and support requests, built in App Studio.",
            defaultViewId: "orders",
            navigation: [
                { label: "Orders", view_id: "orders" },
                { label: "New request", view_id: "request" },
            ],
        },
        delayMs: 250,
        rowHandles: true,
        onAction: (params: ActionParams) => {
            push(`action ${params.componentId}.${params.event}: step ${JSON.stringify(params.step)}, values ${JSON.stringify(params.values)}`);
            if (params.step.type === "workflow.run") {
                const runId = `run_${Math.random().toString(36).slice(2, 10)}`;
                startedAt.set(runId, Date.now());
                return { run_id: runId, status: "running" };
            }
            return { ok: true };
        },
        onRender: (params, response) => {
            const runId = params.context?.runId;
            if (!runId) return response;
            const done = Date.now() - (startedAt.get(runId) ?? 0) > 4000;
            return { ...response, run: { ...response.run, status: done ? "completed" : "running" } };
        },
    });
    return {
        ...mock,
        render: (params) => {
            push(`render ${params.viewId}${params.context?.runId ? ` (run ${params.context.runId})` : ""}`);
            return mock.render(params);
        },
    };
}

/** The demo transport, the log of what it saw, and `push` to log page events next to it. */
export function useDemoTransport() {
    const [log, setLog] = useState<LogEntry[]>([]);
    const { transport, push } = useMemo(() => {
        const push = (text: string) => setLog((prev) => [{ at: new Date().toLocaleTimeString(), text }, ...prev].slice(0, 30));
        return { transport: createDemoTransport(push), push };
    }, []);
    return { transport, log, push };
}
