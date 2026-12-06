import { NotFoundError, errorFromResponse } from "./errors";
import type { Transport } from "./transport";
import type { ActionParams, ActionResult, AppInfo, RenderParams, RenderResponse, SurfaceComponentNode, SurfaceViewDocument } from "./types";

export type MockTransportOptions = {
    /** Screens by view id: a full view document or just its root. */
    views: Record<string, SurfaceViewDocument | SurfaceComponentNode>;
    app?: Partial<AppInfo>;
    /** Answers server steps. Default: a fake run id for `workflow.run`, `{ ok: true }` otherwise. */
    onAction?: (params: ActionParams) => ActionResult | Promise<ActionResult>;
    /** Changes a screen before it's returned (e.g. to show a run's status). With `rowHandles`, actions call it too, to read a table again. */
    onRender?: (params: RenderParams, response: RenderResponse) => RenderResponse | Promise<RenderResponse>;
    /** Simulated latency in ms. */
    delayMs?: number;
    /**
     * Behave like the server's picked-row check (Console API): render adds a `__row_handle` to each row of a table
     * people can pick, and a workflow step that uses `{{selected.<table>.…}}` needs the picked row's handle back in
     * `values`. A missing or unknown handle answers 400 `row_not_picked`; a row gone since it was shown, 409
     * `row_changed`.
     */
    rowHandles?: boolean;
};

const ROW_HANDLE_KEY = "__row_handle";
const SELECTED_TABLE_RE = /\{\{\s*selected\.([^.\s{}]+)\./g;

type Row = Record<string, unknown>;

function withoutHandle(row: Row): Row {
    const { [ROW_HANDLE_KEY]: _handle, ...rest } = row;
    return rest;
}

function sameRow(a: Row, b: Row): boolean {
    if (a.id != null && b.id != null) return String(a.id) === String(b.id);
    return JSON.stringify(withoutHandle(a)) === JSON.stringify(withoutHandle(b));
}

function isPickableTable(node: SurfaceComponentNode): boolean {
    if (node.kind !== "Table") return false;
    const rowSteps = node.events?.onRowClick;
    return node.props?.selectable === true || Boolean(rowSteps?.steps?.length || rowSteps?.action);
}

function walk(node: SurfaceComponentNode, visit: (node: SurfaceComponentNode) => void) {
    visit(node);
    node.children?.forEach((child) => walk(child, visit));
}

export type MockTransport = Transport & {
    readonly kind: "mock";
    /** Every call, in order, for assertions. */
    readonly calls: ({ method: "render"; params: RenderParams } | { method: "action"; params: ActionParams } | { method: "getApp"; appId: string })[];
};

function rootOf(view: SurfaceViewDocument | SurfaceComponentNode): SurfaceComponentNode {
    return "root" in view && view.root && typeof view.root === "object" ? view.root : (view as SurfaceComponentNode);
}

/** In-memory transport for tests, demos and Storybook: no backend, static data. */
export function createMockTransport(options: MockTransportOptions): MockTransport {
    const calls: MockTransport["calls"] = [];
    let runs = 0;
    let signed = 0;
    const issued = new Map<string, { viewId: string; tableId: string; row: Row }>();

    // What the server would render now: the view's tree, after onRender.
    const read = async (params: RenderParams): Promise<RenderResponse> => {
        const view = options.views[params.viewId];
        if (!view) throw new NotFoundError(`No screen “${params.viewId}” in this app`, { code: "view_not_found" });
        const response: RenderResponse = {
            mode: params.context?.runId ? "run" : "start",
            interaction: { mode: "editable" },
            tree: structuredClone(rootOf(view)),
            ...(params.context?.runId ? { run: { run_id: params.context.runId, workflow_ref: params.context.workflowRef, status: "running" } } : {}),
        };
        return options.onRender ? options.onRender(params, response) : response;
    };

    const signRows = (viewId: string, tree: SurfaceComponentNode) =>
        walk(tree, (node) => {
            if (!isPickableTable(node) || !Array.isArray(node.props?.rows)) return;
            const rows = (node.props!.rows as unknown[]).filter((row): row is Row => Boolean(row) && typeof row === "object");
            node.props!.rows = rows.map((row) => {
                const handle = `mock.${viewId}.${node.id}.${++signed}`;
                issued.set(handle, { viewId, tableId: node.id, row: withoutHandle(row) });
                return { ...row, [ROW_HANDLE_KEY]: handle };
            });
        });

    const checkPickedRows = async (params: ActionParams) => {
        if (!params.step.type.startsWith("workflow.")) return;
        // Like the server, read the references from the step the app stores: the page has already filled in the one it sent.
        const view = options.views[params.viewId];
        let stored: unknown;
        if (view) walk(rootOf(view), (node) => {
            if (node.id === params.componentId) stored = node.events?.[params.event];
        });
        const tables = new Set([...JSON.stringify(stored ?? params.step).matchAll(SELECTED_TABLE_RE)].map((m) => m[1]));
        for (const tableId of tables) {
            const picked = params.values[tableId] as Row | null | undefined;
            const handle = picked && typeof picked === "object" ? picked[ROW_HANDLE_KEY] : undefined;
            const info = typeof handle === "string" ? issued.get(handle) : undefined;
            if (!info || info.tableId !== tableId || info.viewId !== params.viewId) {
                throw errorFromResponse(400, { error: "row_not_picked", message: "Pick a row in the table first." });
            }
            // Read the table again, as the server re-reads a query-backed table.
            let current: Row[] = [];
            walk((await read({ appId: params.appId, viewId: params.viewId, context: params.context })).tree, (node) => {
                if (node.id === tableId && Array.isArray(node.props?.rows)) current = node.props!.rows as Row[];
            });
            if (!current.some((row) => row && typeof row === "object" && sameRow(row, info.row))) {
                throw errorFromResponse(409, { error: "row_changed", message: "That row has changed or is no longer there. Refresh and pick it again." });
            }
        }
    };
    const wait = () => (options.delayMs ? new Promise<void>((resolve) => setTimeout(resolve, options.delayMs)) : Promise.resolve());

    return {
        kind: "mock",
        calls,
        async render(params) {
            calls.push({ method: "render", params });
            await wait();
            const final = await read(params);
            if (options.rowHandles) signRows(params.viewId, final.tree);
            return final;
        },
        async action(params) {
            calls.push({ method: "action", params });
            await wait();
            if (options.rowHandles) await checkPickedRows(params);
            if (options.onAction) return options.onAction(params);
            if (params.step.type === "workflow.run") return { run_id: `run_mock_${++runs}`, status: "running" };
            return { ok: true };
        },
        async getApp({ appId }) {
            calls.push({ method: "getApp", appId });
            const viewIds = Object.keys(options.views);
            return {
                id: appId,
                name: options.app?.name ?? "Mock app",
                description: options.app?.description,
                defaultViewId: options.app?.defaultViewId ?? viewIds[0],
                navigation:
                    options.app?.navigation ??
                    viewIds.map((id) => {
                        const view = options.views[id];
                        return { view_id: id, label: "name" in view && typeof view.name === "string" ? view.name : id };
                    }),
                releaseVersion: options.app?.releaseVersion,
            };
        },
    };
}
