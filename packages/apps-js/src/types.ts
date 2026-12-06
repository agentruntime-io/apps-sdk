/**
 * App document types. Copied from the AgentRuntime Console
 * without any Console imports, so the Console can later import them from here.
 */

/** Position and size of a component on a canvas (absolute-layout) screen, in px. */
export type SurfaceNodeLayout = {
    x: number;
    y: number;
    w: number;
    h: number;
};

export type SurfaceComponentNode = {
    id: string;
    kind: string;
    props?: Record<string, unknown>;
    layout?: SurfaceNodeLayout;
    children?: SurfaceComponentNode[];
    /** `steps` run in order (see eventSteps); `action` is the first workflow step, for older readers. */
    events?: Record<string, { action?: Record<string, unknown>; steps?: Record<string, unknown>[]; options?: Record<string, unknown> }>;
};

/** One thing that happens when a component's event fires. Workflow steps run on the server; ui.* steps run in the page. */
export type SurfaceStep =
    | {
          type: "workflow.run";
          workflow_ref: string;
          collect_workflow_inputs?: boolean;
          params?: Record<string, unknown>;
          /** What it starts: "published" or a version number; absent = Live. */
          workflow_target?: "published" | number;
      }
    | {
          type: "workflow.operation";
          workflow_ref: string;
          node_id?: string;
          operation: "approve" | "reject";
          collect_context_edits?: boolean;
      }
    | { type: "workflow.cancel"; workflow_ref: string }
    | { type: "ui.message"; text: string; tone?: "success" | "info" | "warning" }
    | { type: "ui.navigate"; view_id: string }
    | { type: "ui.open_url"; url: string }
    | { type: "ui.set_value"; component_id: string; value: unknown }
    | { type: "ui.refresh" };

export type SurfaceStepType = SurfaceStep["type"];

export type SurfaceEventOptions = {
    /** Ask this question before running; empty means don't ask. */
    confirm?: string;
    /** Stop when a required field is empty. Defaults to true. */
    require_valid?: boolean;
    /** Disable the component while the steps run. Defaults to true. */
    disable_while_running?: boolean;
    /** Plain-language message shown when a step fails. */
    error_message?: string;
};

export type SurfaceEventConfig = {
    /** First workflow step, kept for older readers of the document. */
    action?: Record<string, unknown>;
    steps?: SurfaceStep[];
    options?: SurfaceEventOptions;
};

/** Events the server accepts on the action route today. */
export type SurfaceEventName = "onClick" | "onSubmit" | "onChange" | "onRowClick";

export type SurfaceViewDocument = {
    schema_version: string;
    id: string;
    name: string;
    workflows?: { workflow_ref: string; role?: string }[];
    root: SurfaceComponentNode;
};

export type SurfaceNavItem = {
    label: string;
    view_id: string;
};

export type SurfaceAppManifest = {
    schema_version?: string;
    id?: string;
    name?: string;
    description?: string;
    icon?: string;
    default_view_id?: string;
    navigation?: SurfaceNavItem[];
    config?: Record<string, unknown>;
};

export type SurfaceBinding = {
    source: string;
    workflow_ref?: string;
    node_id?: string;
    path?: string;
    query_id?: string;
    connection_id?: string;
    tool?: string;
    args?: Record<string, unknown>;
    key?: string;
    value?: unknown;
    transform?: string | { op: string; value: string };
};

export type InteractionMode = "editable" | "read_only" | "closed";

/**
 * Where a screen is shown. On today's Console API, "preview" acts on the Studio draft (needs edit permission);
 * every other host uses the latest shared version.
 */
export type RenderHost = "standalone" | "inline" | "embed" | "preview";

/** What `/v1/surfaces/render` returns: the screen's tree with its data filled in. */
export type RenderResponse = {
    mode: "run" | "browse" | "start";
    interaction: { mode: InteractionMode; reason?: string };
    tree: SurfaceComponentNode;
    bind_compile?: Record<string, unknown>;
    run?: { run_id?: string; workflow_ref?: string; status?: string };
    gate?: { task_id?: string; node_id?: string };
    subscription?: { channel: "run"; run_id: string };
};

/** What an action returns. A started run carries `run_id`. */
export type ActionResult = Record<string, unknown> & { run_id?: string };

/** The run (and waiting step) a screen is about. */
export type RunContext = {
    runId?: string;
    taskId?: string;
    workflowRef?: string;
    nodeId?: string;
};

export type RenderParams = {
    appId: string;
    viewId: string;
    /** Values for the screen's input parameters (visitor/embed renders). The Console transport ignores them. */
    inputs?: Record<string, string | number | boolean>;
    context?: RunContext;
    signal?: AbortSignal;
};

export type ActionParams = {
    appId: string;
    viewId: string;
    componentId: string;
    event: SurfaceEventName | (string & {});
    /** The step to run, with picked-row references already filled in. Today's server matches it against the stored step. */
    step: SurfaceStep;
    /** The screen's current values (fields and picked rows), keyed by component id. */
    values: Record<string, unknown>;
    context?: RunContext;
    signal?: AbortSignal;
};

/** App details the host needs for its screen tabs and default screen. */
export type AppInfo = {
    id: string;
    name: string;
    description?: string;
    defaultViewId?: string;
    navigation: SurfaceNavItem[];
    /** Shared version served; 0 when the app was never shared (the draft is served). */
    releaseVersion?: number;
};
