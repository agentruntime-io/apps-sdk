/** Ported from the AgentRuntime Console (row handles). */
import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";
import { walkNodes } from "./document";
import { getEventSteps } from "./eventSteps";
import { nodeDisplayName } from "./nodeNames";

/**
 * Picked table rows. A table whose rows people can pick keeps the picked row as its value (the screen's
 * values, keyed by the table's id). Steps read it through `{{selected.<table id>.<column>}}`. The page fills
 * these in for its own steps; for workflow steps the server fills them from the picked row's handle, so a
 * workflow only gets a row the app showed.
 */

/** The event a table fires when someone clicks one of its rows. The clicked row is picked first. */
export const ROW_CLICK_EVENT = "onRowClick";

/** The field the server adds to each rendered row people can pick: a signature it checks when a step uses the row. */
export const ROW_HANDLE_KEY = "__row_handle";

export type TableColumn = { key: string; label: string };
export type PickableTable = { id: string; name: string; columns: TableColumn[] };

export function tableColumns(node: SurfaceComponentNode): TableColumn[] {
    const raw = node.props?.columns;
    if (!Array.isArray(raw)) return [];
    return raw.flatMap((entry) => {
        const col = entry as { key?: unknown; label?: unknown };
        const key = typeof col.key === "string" ? col.key.trim() : "";
        if (!key) return [];
        const label = typeof col.label === "string" && col.label.trim() ? col.label.trim() : key;
        return [{ key, label }];
    });
}

/** People can click this table's rows: “People can pick a row” is on, or a row click runs steps. */
export function rowsArePickable(node: SurfaceComponentNode): boolean {
    return node.kind === "Table" && (node.props?.selectable === true || getEventSteps(node, ROW_CLICK_EVENT).length > 0);
}

/** Tables on the screen whose picked row steps can read. `include` adds a table whose row steps are being edited. */
export function pickableTables(root: SurfaceComponentNode, include?: string): PickableTable[] {
    const out: PickableTable[] = [];
    walkNodes(root, (node) => {
        if (node.kind !== "Table" || (!rowsArePickable(node) && node.id !== include)) return;
        out.push({ id: node.id, name: nodeDisplayName(node), columns: tableColumns(node) });
    });
    return out;
}

export function selectedRowToken(tableId: string, column: string): string {
    return `{{selected.${tableId}.${column}}}`;
}

const TOKEN_RE = /\{\{\s*selected\.([^.\s{}]+)\.([^{}]+?)\s*\}\}/g;
const EXACT_TOKEN_RE = /^\{\{\s*selected\.([^.\s{}]+)\.([^{}]+?)\s*\}\}$/;

/** The table and column when `value` is exactly one picked-row reference. */
export function parseSelectedToken(value: unknown): { tableId: string; column: string } | null {
    if (typeof value !== "string") return null;
    const match = EXACT_TOKEN_RE.exec(value.trim());
    return match ? { tableId: match[1], column: match[2].trim() } : null;
}

export function selectedRow(values: Record<string, unknown> | undefined, tableId: string): Record<string, unknown> | null {
    const row = values?.[tableId];
    return row && typeof row === "object" && !Array.isArray(row) ? (row as Record<string, unknown>) : null;
}

/** Same row across data refreshes: by `id` when both rows have one, else by content (not the row's handle). */
export function sameRow(a: unknown, b: unknown): boolean {
    if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
    const left = a as Record<string, unknown>;
    const right = b as Record<string, unknown>;
    if (left.id != null && right.id != null) return String(left.id) === String(right.id);
    return JSON.stringify(withoutHandle(left)) === JSON.stringify(withoutHandle(right));
}

function withoutHandle(row: Record<string, unknown>): Record<string, unknown> {
    if (!(ROW_HANDLE_KEY in row)) return row;
    const { [ROW_HANDLE_KEY]: _handle, ...rest } = row;
    return rest;
}

/** Ids of the tables whose picked row `value` refers to, searched through objects and arrays. */
export function tablesReferencedIn(value: unknown, out: Set<string> = new Set()): Set<string> {
    if (typeof value === "string") {
        for (const match of value.matchAll(TOKEN_RE)) out.add(match[1]);
    } else if (Array.isArray(value)) {
        for (const item of value) tablesReferencedIn(item, out);
    } else if (value && typeof value === "object") {
        for (const item of Object.values(value)) tablesReferencedIn(item, out);
    }
    return out;
}

function cellText(value: unknown): string {
    if (value === undefined || value === null) return "";
    return typeof value === "object" ? JSON.stringify(value) : String(value);
}

/**
 * Fills in picked-row references from `values`. A string that is only a reference becomes the cell itself
 * (keeping numbers and booleans); references inside longer text become text. Nothing picked reads as "".
 */
export function resolveSelectedTokens<T>(value: T, values: Record<string, unknown>): T {
    if (typeof value === "string") {
        const exact = parseSelectedToken(value);
        if (exact) {
            const cell = selectedRow(values, exact.tableId)?.[exact.column];
            return (cell === undefined || cell === null ? "" : cell) as T;
        }
        return value.replace(TOKEN_RE, (_, tableId: string, column: string) => cellText(selectedRow(values, tableId)?.[column.trim()])) as T;
    }
    if (Array.isArray(value)) return value.map((item) => resolveSelectedTokens(item, values)) as T;
    if (value && typeof value === "object") {
        return Object.fromEntries(Object.entries(value).map(([key, item]) => [key, resolveSelectedTokens(item, values)])) as T;
    }
    return value;
}

/** “Orders · Order ID” for a reference, using the tables on the screen. */
export function describeSelectedToken(value: unknown, tables: PickableTable[]): string | null {
    const ref = parseSelectedToken(value);
    if (!ref) return null;
    const table = tables.find((t) => t.id === ref.tableId);
    const column = table?.columns.find((c) => c.key === ref.column);
    return `${table?.name ?? ref.tableId} · ${column?.label ?? ref.column}`;
}
