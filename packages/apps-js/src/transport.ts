import type { ActionParams, ActionResult, AppInfo, RenderParams, RenderResponse } from "./types";

/** A change on a run the screen shows. Only the future embed transport sends these (SSE). */
export type RunEvent = { type: string; run_id: string; status?: string; [key: string]: unknown };

/**
 * How the client talks to AgentRuntime. The default is the Console HTTP API (`createConsoleTransport`); the
 * `/v1/embed/*` transport replaces it once those routes exist; tests and demos use an in-memory one.
 */
export interface Transport {
    /** "console", "embed", "mock"… for logs and dev tools. */
    readonly kind: string;
    /** Loads a screen with its data. */
    render(params: RenderParams): Promise<RenderResponse>;
    /** Runs one server step of a component's event (start, approve/send back, cancel). */
    action(params: ActionParams): Promise<ActionResult>;
    /** App name, screens and default screen. Optional: hosts that don't show screen tabs never call it. */
    getApp?(params: { appId: string; signal?: AbortSignal }): Promise<AppInfo>;
    /** Live run updates. Returns an unsubscribe function. Hosts poll render when a transport lacks it. */
    subscribeRun?(params: { appId: string; runId: string; onEvent: (event: RunEvent) => void; onError?: (err: unknown) => void }): () => void;
}
