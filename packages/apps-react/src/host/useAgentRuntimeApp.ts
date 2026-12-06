import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentRuntimeClient, AppInfo, RenderResponse, RunContext, SurfaceComponentNode, SurfaceNavItem } from "@agentruntime-labs/apps-js";
import { findNode } from "../lib/document";
import { getEventOptions, getEventSteps, isServerStep } from "../lib/eventSteps";
import { nodeDisplayName } from "../lib/nodeNames";
import { ROW_CLICK_EVENT } from "../lib/rowSelection";
import { emptyRequiredFields, runEventSteps, unpickedRowsMessage } from "../lib/runSteps";
import type { SurfaceRendererProps } from "../renderer/SurfaceRenderer";
import { useOptionalAgentRuntime } from "./provider";

export type AppMessage = { text: string; tone: "success" | "info" | "warning" | "error" };

export type UseAgentRuntimeAppOptions = {
    /** App id. */
    app: string;
    /** Screen (view id) to open. Without it, the app's default screen (needs a transport that can load app details). */
    view?: string;
    /** Show this run's data (and act on it). */
    runId?: string;
    /** The waiting step (human task) this screen completes. */
    taskId?: string;
    workflowRef?: string;
    /** Screen tabs: a list, or "app" to use the app's own navigation. None by default. */
    navigation?: SurfaceNavItem[] | "app";
    /** While a run is in progress, reload the screen this often (ms). Default 5000; 0 turns it off. */
    refreshIntervalMs?: number;
    /** A `ui.navigate` step or a screen tab moved to another screen. */
    onNavigate?: (viewId: string) => void;
    /** A step started a run, or Start over left it. */
    onRunChange?: (context: RunContext) => void;
    /** Every message a step shows (and every step failure). */
    onMessage?: (message: AppMessage) => void;
    /** Loading or action errors (typed errors from @agentruntime-labs/apps-js). */
    onError?: (error: unknown) => void;
    /** Opens links from `ui.open_url` (already checked to be http/https). Default: a new tab, no opener. */
    openUrl?: (url: string) => void;
    /** Asks the event's confirm question. Default: the app's own dialog. */
    confirm?: (question: string) => boolean | Promise<boolean>;
    /** Defaults to the provider's client. */
    client?: AgentRuntimeClient;
};

export type AppStatus = "loading" | "ready" | "error" | "no-view";

type PendingConfirm = { node: SurfaceComponentNode; event: string; question: string; values?: Record<string, unknown> };

type RenderState = { key: string; data: RenderResponse | null; error: unknown; fetching: boolean };

const TERMINAL_RUN_STATUSES = new Set(["completed", "succeeded", "success", "failed", "failure", "error", "stopped", "cancelled", "canceled"]);

function defaultOpenUrl(url: string) {
    if (typeof window !== "undefined") window.open(url, "_blank", "noopener,noreferrer");
}

/**
 * Headless host: loads a screen, keeps field and picked-row values, runs event steps (server steps through the
 * client), shows messages, asks confirm questions and moves between screens. `<AgentRuntimeApp>` is this hook plus
 * default chrome; build your own chrome on it with `<AppRoot>` and `<SurfaceRenderer {...app.rendererProps} />`.
 */
export function useAgentRuntimeApp(options: UseAgentRuntimeAppOptions) {
    const providerValue = useOptionalAgentRuntime();
    const client = options.client ?? providerValue?.client;
    if (!client) throw new Error("useAgentRuntimeApp: wrap your app in <AgentRuntimeProvider> or pass `client`.");
    const appId = options.app;

    const [viewId, setViewId] = useState(options.view ?? "");
    const [context, setContext] = useState<RunContext>({ runId: options.runId, taskId: options.taskId, workflowRef: options.workflowRef });
    const [values, setValues] = useState<Record<string, unknown>>({});
    const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
    const [busy, setBusy] = useState<Set<string>>(new Set());
    const [message, setMessage] = useState<AppMessage | null>(null);
    const [pendingConfirm, setPendingConfirm] = useState<PendingConfirm | null>(null);
    const [appInfo, setAppInfo] = useState<{ appId: string; info: AppInfo | null; error: unknown } | null>(null);
    const [tick, setTick] = useState(0);
    const [render, setRender] = useState<RenderState>({ key: "", data: null, error: null, fetching: false });

    // Callbacks read through a ref so inline props don't restart effects.
    const callbacks = useRef(options);
    callbacks.current = options;

    // Props win when they change (an integrator driving the screen or run from its own router).
    useEffect(() => {
        if (options.view === undefined) return;
        setViewId(options.view);
        setValues({});
        setFieldErrors({});
    }, [options.view]);
    useEffect(() => {
        setContext({ runId: options.runId, taskId: options.taskId, workflowRef: options.workflowRef });
    }, [options.runId, options.taskId, options.workflowRef]);

    const needsAppInfo = options.navigation === "app" || !viewId;
    useEffect(() => {
        if (!needsAppInfo || !appId) return;
        let cancelled = false;
        const controller = new AbortController();
        client
            .getApp({ appId, signal: controller.signal })
            .then((info) => !cancelled && setAppInfo({ appId, info, error: null }))
            .catch((error) => {
                if (cancelled) return;
                setAppInfo({ appId, info: null, error });
                callbacks.current.onError?.(error);
            });
        return () => {
            cancelled = true;
            controller.abort();
        };
    }, [client, appId, needsAppInfo]);

    const info = appInfo?.appId === appId ? appInfo : null;
    const activeViewId = viewId || info?.info?.defaultViewId || info?.info?.navigation[0]?.view_id || "";
    const navigation = useMemo(() => {
        if (Array.isArray(options.navigation)) return options.navigation.filter((entry) => entry?.view_id);
        if (options.navigation === "app") return info?.info?.navigation ?? [];
        return [];
    }, [options.navigation, info]);

    const renderKey = JSON.stringify([appId, activeViewId, context.runId ?? "", context.taskId ?? "", context.workflowRef ?? ""]);
    const refresh = useCallback(() => setTick((n) => n + 1), []);

    useEffect(() => {
        if (!appId || !activeViewId) return;
        let cancelled = false;
        const controller = new AbortController();
        // A new screen or run shows the loading state; a refresh of the same one keeps the screen up meanwhile.
        setRender((prev) => (prev.key === renderKey ? { ...prev, fetching: true } : { key: renderKey, data: null, error: null, fetching: true }));
        client
            .render({ appId, viewId: activeViewId, context, signal: controller.signal })
            .then((data) => !cancelled && setRender({ key: renderKey, data, error: null, fetching: false }))
            .catch((error) => {
                if (cancelled) return;
                setRender((prev) => ({ ...prev, key: renderKey, error, fetching: false }));
                callbacks.current.onError?.(error);
            });
        return () => {
            cancelled = true;
            controller.abort();
        };
        // `context` is covered by renderKey.
    }, [client, appId, activeViewId, renderKey, tick]);

    const current = render.key === renderKey ? render : null;
    const tree = current?.data?.tree ?? null;
    const runStatus = current?.data?.run?.status != null ? String(current.data.run.status) : "";

    // Live updates: the transport's run events when it has them, else polling while the run is in progress.
    const refreshIntervalMs = options.refreshIntervalMs ?? 5000;
    useEffect(() => {
        if (!context.runId) return;
        if (client.transport.subscribeRun) {
            return client.transport.subscribeRun({ appId, runId: context.runId, onEvent: refresh, onError: (err) => callbacks.current.onError?.(err) });
        }
        if (!refreshIntervalMs || TERMINAL_RUN_STATUSES.has(runStatus.toLowerCase())) return;
        const timer = setInterval(refresh, refreshIntervalMs);
        return () => clearInterval(timer);
    }, [client, appId, context.runId, runStatus, refreshIntervalMs, refresh]);

    const showMessage = useCallback((next: AppMessage) => {
        setMessage(next);
        callbacks.current.onMessage?.(next);
    }, []);

    // Read the latest values inside async step runs.
    const valuesRef = useRef(values);
    valuesRef.current = values;
    const treeRef = useRef(tree);
    treeRef.current = tree;
    const contextRef = useRef(context);
    contextRef.current = context;

    const tableName = useCallback((tableId: string) => {
        const screen = treeRef.current;
        return (screen && nodeDisplayName(findNode(screen, tableId))) || "the table";
    }, []);

    /**
     * What can be checked without the server, before anything is asked or sent: required fields (for clicks and row
     * clicks that send something to the server) and the rows the steps need picked. Shows what's missing and returns
     * false. Runs before the confirm question, so nobody confirms an action that can't run.
     */
    const precheck = useCallback(
        (node: SurfaceComponentNode, event: string, values: Record<string, unknown>): boolean => {
            const steps = getEventSteps(node, event);
            if (steps.length === 0) return false;
            const screen = treeRef.current;
            // A Back or Cancel button that only moves between screens is never stopped by an empty field.
            const sends = steps.some(isServerStep);
            if ((event === "onClick" || event === ROW_CLICK_EVENT) && sends && getEventOptions(node, event).require_valid && screen) {
                const missing = emptyRequiredFields(screen, values);
                if (missing.length > 0) {
                    setFieldErrors(Object.fromEntries(missing.map((m) => [m.id, "Fill this in"])));
                    return false;
                }
            }
            const unpicked = unpickedRowsMessage(steps, values, tableName);
            if (unpicked) {
                setFieldErrors({});
                showMessage({ text: unpicked, tone: "warning" });
                return false;
            }
            return true;
        },
        [showMessage, tableName],
    );

    const runSteps = useCallback(
        async (node: SurfaceComponentNode, event: string, extra?: Record<string, unknown>) => {
            const steps = getEventSteps(node, event);
            const eventOptions = getEventOptions(node, event);
            // A row click passes the row it picked; the values state hasn't caught up yet.
            const runValues = extra ? { ...valuesRef.current, ...extra } : valuesRef.current;
            // Again here: values can change while a confirm question is open.
            if (!precheck(node, event, runValues)) return;
            setFieldErrors({});
            setMessage(null);
            if (eventOptions.disable_while_running) setBusy((prev) => new Set(prev).add(node.id));
            let ctx = contextRef.current;
            let runChanged = false;
            let navigateTo = "";
            await runEventSteps(
                steps,
                eventOptions,
                {
                    runServerStep: async (step) => {
                        try {
                            const result = await client.action({
                                appId,
                                viewId: activeViewId,
                                componentId: node.id,
                                event,
                                step,
                                values: runValues,
                                context: ctx,
                            });
                            const nextRunId = result?.run_id != null ? String(result.run_id) : "";
                            const ref = "workflow_ref" in step ? step.workflow_ref : "";
                            if (nextRunId && nextRunId !== ctx.runId) {
                                ctx = { runId: nextRunId, taskId: undefined, workflowRef: ref || ctx.workflowRef };
                                runChanged = true;
                            }
                            return result;
                        } catch (err) {
                            callbacks.current.onError?.(err);
                            throw err;
                        }
                    },
                    showMessage: (text, tone) => showMessage({ text, tone }),
                    navigate: (target) => {
                        navigateTo = target;
                    },
                    openUrl: (url) => (callbacks.current.openUrl ?? defaultOpenUrl)(url),
                    setValue: (componentId, value) => setValues((prev) => ({ ...prev, [componentId]: value })),
                    refresh,
                    tableName,
                },
                "live",
                runValues,
            );
            setBusy((prev) => {
                const next = new Set(prev);
                next.delete(node.id);
                return next;
            });
            if (navigateTo || runChanged) setValues({});
            if (runChanged) {
                setContext(ctx);
                callbacks.current.onRunChange?.(ctx);
            }
            if (navigateTo) {
                setViewId(navigateTo);
                callbacks.current.onNavigate?.(navigateTo);
            }
            refresh();
        },
        [activeViewId, appId, client, precheck, refresh, showMessage, tableName],
    );

    const handleEvent = useCallback(
        (node: SurfaceComponentNode, event: string, extra?: Record<string, unknown>) => {
            if (!precheck(node, event, extra ? { ...valuesRef.current, ...extra } : valuesRef.current)) return;
            const question = getEventOptions(node, event).confirm?.trim();
            if (question) {
                const ask = callbacks.current.confirm;
                if (ask) {
                    void Promise.resolve(ask(question)).then((ok) => {
                        if (ok) void runSteps(node, event, extra);
                    });
                } else {
                    setPendingConfirm({ node, event, question, values: extra });
                }
                return;
            }
            void runSteps(node, event, extra);
        },
        [precheck, runSteps],
    );

    const answerConfirm = useCallback(
        (ok: boolean) => {
            setPendingConfirm(null);
            if (ok && pendingConfirm) void runSteps(pendingConfirm.node, pendingConfirm.event, pendingConfirm.values);
        },
        [pendingConfirm, runSteps],
    );

    const dismissMessage = useCallback(() => setMessage(null), []);

    const setValue = useCallback(
        (componentId: string, value: unknown) => {
            setValues((prev) => ({ ...prev, [componentId]: value }));
            setFieldErrors((prev) => {
                if (!prev[componentId]) return prev;
                const next = { ...prev };
                delete next[componentId];
                return next;
            });
            const changed = treeRef.current ? findNode(treeRef.current, componentId) : null;
            if (changed && changed.kind !== "TextField" && changed.kind !== "TextArea" && getEventSteps(changed, "onChange").length > 0) {
                // The new value goes along: the values state hasn't caught up yet.
                handleEvent(changed, "onChange", { [componentId]: value });
            }
        },
        [handleEvent],
    );

    const navigate = useCallback((target: string) => {
        setValues({});
        setFieldErrors({});
        setMessage(null);
        setViewId(target);
        callbacks.current.onNavigate?.(target);
    }, []);

    const startOver = useCallback(() => {
        const cleared: RunContext = {};
        setValues({});
        setContext(cleared);
        callbacks.current.onRunChange?.(cleared);
    }, []);

    const appError = info?.error && !viewId ? info.error : null;
    let status: AppStatus;
    if (appError) status = "error";
    else if (!activeViewId) status = needsAppInfo && !info ? "loading" : "no-view";
    else if (!current || (!current.data && !current.error)) status = "loading";
    else if (!current.data) status = "error";
    else status = "ready";

    const rendererProps: SurfaceRendererProps | null = tree
        ? {
              node: tree,
              interactionMode: current?.data?.interaction?.mode ?? "editable",
              draft: values,
              fieldErrors,
              busyIds: busy,
              onDraftChange: setValue,
              onEvent: handleEvent,
          }
        : null;

    return {
        status,
        /** The latest render (screen tree, interaction mode, run). Kept while a refresh is in flight. */
        render: current?.data ?? null,
        error: appError ?? current?.error ?? null,
        isFetching: Boolean(current?.fetching),
        appInfo: info?.info ?? null,
        viewId: activeViewId,
        navigation,
        context,
        runStatus,
        values,
        fieldErrors,
        busyIds: busy as ReadonlySet<string>,
        message,
        pendingConfirm: pendingConfirm ? { question: pendingConfirm.question } : null,
        /** Props for `<SurfaceRenderer>`; null until the screen has loaded. */
        rendererProps,
        setValue,
        handleEvent,
        answerConfirm,
        dismissMessage,
        navigate,
        startOver,
        refresh,
    };
}

export type AgentRuntimeAppState = ReturnType<typeof useAgentRuntimeApp>;
