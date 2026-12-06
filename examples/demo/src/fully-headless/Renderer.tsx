/**
 * A renderer of your own for the app's screen tree: plain markup and this page's Tailwind, no package components or
 * CSS. It reads the tree and values from `useAgentRuntimeApp` and reports back through its handlers; the library
 * still decides what a click does (steps, confirm, required fields, picked rows, runs).
 */
import type { ReactNode } from "react";
import {
    ROW_CLICK_EVENT,
    absoluteChildrenToFlowRows,
    formatSurfaceDisplayValue,
    getEventSteps,
    rowsArePickable,
    sameRow,
    type AgentRuntimeAppState,
    type SurfaceComponentNode,
} from "@agentruntime-labs/apps-react";

type Ctx = AgentRuntimeAppState;

const str = (value: unknown, fallback = "") => (value === undefined || value === null ? fallback : String(value));
const rowsOf = (value: unknown) => (Array.isArray(value) ? (value as Record<string, unknown>[]) : []);

function Field({ node, ctx, children }: { node: SurfaceComponentNode; ctx: Ctx; children: ReactNode }) {
    const error = ctx.fieldErrors[node.id];
    return (
        <label className="grid gap-1.5 text-sm">
            {node.props?.label ? (
                <span className="font-medium text-zinc-700">
                    {str(node.props.label)}
                    {node.props.required ? <span className="text-rose-500"> *</span> : null}
                </span>
            ) : null}
            {children}
            {error ? <span className="text-xs font-medium text-rose-600">{error}</span> : null}
        </label>
    );
}

const inputClass =
    "w-full rounded-lg border-0 bg-white px-3 py-2 text-sm text-zinc-900 shadow-sm ring-1 ring-zinc-300 ring-inset focus:ring-2 focus:ring-teal-600 focus:outline-none disabled:opacity-50 aria-[invalid=true]:ring-rose-400";

export function Node({ node, ctx }: { node: SurfaceComponentNode; ctx: Ctx }) {
    const props = node.props ?? {};
    const editable = ctx.render?.interaction.mode === "editable";
    const value = ctx.values[node.id];
    const children = node.children?.map((child) => <Node key={child.id} node={child} ctx={ctx} />);
    const invalid = ctx.fieldErrors[node.id] ? true : undefined;

    switch (node.kind) {
        case "Stack":
            if (props.layoutMode === "absolute") {
                // Canvas screens: the library's helper turns positions into rows, as the built-in renderer does.
                return (
                    <div className="grid gap-4">
                        {absoluteChildrenToFlowRows(node.children ?? []).map((row, i) => (
                            <div key={row.items[0]?.node.id ?? i} className="flex flex-wrap gap-4">
                                {row.items.map((item) => (
                                    <div key={item.node.id} className="min-w-40" style={{ flex: `1 1 ${item.widthPct}%` }}>
                                        <Node node={item.node} ctx={ctx} />
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                );
            }
            return <div className={props.direction === "horizontal" ? "flex flex-wrap items-center gap-2" : "grid gap-5"}>{children}</div>;
        case "Grid":
            return <div className="grid gap-3" style={{ gridTemplateColumns: `repeat(${Number(props.columns ?? 2)}, minmax(0, 1fr))` }}>{children}</div>;
        case "Text":
            if (props.variant === "heading") return <h2 className="text-xl font-semibold text-zinc-900">{formatSurfaceDisplayValue(props.content)}</h2>;
            return <p className={props.variant === "muted" ? "text-sm text-zinc-500" : "text-sm"}>{formatSurfaceDisplayValue(props.content)}</p>;
        case "Metric":
            return (
                <div className="rounded-xl bg-teal-50 p-4">
                    <div className="text-xs font-medium tracking-wide text-teal-700 uppercase">{str(props.label)}</div>
                    <div className="mt-1 text-2xl font-semibold text-teal-950">{str(props.value)}</div>
                </div>
            );
        case "Badge":
            return <span className="self-center justify-self-start rounded-full bg-zinc-900 px-3 py-1 text-xs font-medium text-white">{formatSurfaceDisplayValue(props.label)}</span>;
        case "Button": {
            const busy = ctx.busyIds.has(node.id);
            const style =
                props.variant === "outline" || props.variant === "ghost"
                    ? "bg-white text-zinc-800 ring-1 ring-zinc-300 hover:bg-zinc-50"
                    : props.variant === "secondary"
                      ? "bg-teal-100 text-teal-900 hover:bg-teal-200"
                      : "bg-teal-700 text-white hover:bg-teal-800";
            return (
                <button
                    type="button"
                    disabled={!editable || busy || props.disabled === true}
                    onClick={() => ctx.handleEvent(node, "onClick")}
                    className={`rounded-lg px-4 py-2 text-sm font-semibold shadow-sm disabled:opacity-50 ${style}`}
                >
                    {busy ? "Working…" : str(props.label, "Action")}
                </button>
            );
        }
        case "TextField":
            return (
                <Field node={node} ctx={ctx}>
                    <input
                        className={inputClass}
                        type={props.inputType === "date" ? "date" : props.inputType === "number" ? "number" : "text"}
                        placeholder={str(props.placeholder)}
                        disabled={!editable || !props.editable}
                        aria-invalid={invalid}
                        value={str(value ?? props.value)}
                        onChange={(e) => ctx.setValue(node.id, e.target.value)}
                    />
                </Field>
            );
        case "TextArea":
            return (
                <Field node={node} ctx={ctx}>
                    <textarea
                        className={inputClass}
                        rows={Number(props.rows ?? 3)}
                        disabled={!editable || !props.editable}
                        aria-invalid={invalid}
                        value={str(value ?? props.value)}
                        onChange={(e) => ctx.setValue(node.id, e.target.value)}
                    />
                </Field>
            );
        case "Select": {
            const options = (Array.isArray(props.options) ? props.options : []) as { value?: string; label?: string }[];
            return (
                <Field node={node} ctx={ctx}>
                    <select
                        className={inputClass}
                        disabled={!editable || !props.editable}
                        aria-invalid={invalid}
                        value={str(value ?? props.value)}
                        onChange={(e) => ctx.setValue(node.id, e.target.value)}
                    >
                        <option value="">{str(props.placeholder, "Choose…")}</option>
                        {options.map((o) => (
                            <option key={o.value ?? o.label} value={str(o.value ?? o.label)}>
                                {str(o.label ?? o.value)}
                            </option>
                        ))}
                    </select>
                </Field>
            );
        }
        case "Switch":
        case "Checkbox":
            return (
                <label className="flex items-center gap-2 text-sm">
                    <input
                        type="checkbox"
                        className="size-4 accent-teal-700"
                        disabled={!editable || !props.editable}
                        checked={Boolean(value ?? props.checked)}
                        onChange={(e) => ctx.setValue(node.id, e.target.checked)}
                    />
                    {str(props.label)}
                    {ctx.fieldErrors[node.id] ? <span className="text-xs text-rose-600">({ctx.fieldErrors[node.id]})</span> : null}
                </label>
            );
        case "Rating":
            return (
                <div className="grid gap-1.5 text-sm">
                    <span className="font-medium text-zinc-700">{str(props.label)}</span>
                    <div className="flex gap-1">
                        {[1, 2, 3, 4, 5].map((n) => (
                            <button
                                key={n}
                                type="button"
                                aria-pressed={value === n}
                                onClick={() => ctx.setValue(node.id, n)}
                                className={`text-2xl ${typeof value === "number" && n <= value ? "text-amber-400" : "text-zinc-300"}`}
                                aria-label={`${n} of 5`}
                            >
                                ★
                            </button>
                        ))}
                    </div>
                </div>
            );
        case "Table": {
            const columns = (Array.isArray(props.columns) ? props.columns : []) as { key: string; label?: string }[];
            const pickable = rowsArePickable(node);
            const pick = (row: Record<string, unknown>) => {
                if (!pickable || !editable || ctx.busyIds.has(node.id)) return;
                // Same picking as the built-in table: the row is the table's value, then its row steps run with it.
                ctx.setValue(node.id, row);
                if (getEventSteps(node, ROW_CLICK_EVENT).length > 0) ctx.handleEvent(node, ROW_CLICK_EVENT, { [node.id]: row });
            };
            return (
                <div className="grid gap-2">
                    {props.title ? <h3 className="text-sm font-semibold">{str(props.title)}</h3> : null}
                    <div className="overflow-hidden rounded-xl ring-1 ring-zinc-200">
                        <table className="w-full text-left text-sm">
                            <thead className="bg-zinc-50 text-xs text-zinc-500 uppercase">
                                <tr>
                                    {columns.map((c) => (
                                        <th key={c.key} className="px-4 py-2 font-medium">
                                            {c.label ?? c.key}
                                        </th>
                                    ))}
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-zinc-100 bg-white">
                                {rowsOf(props.rows).map((row, i) => {
                                    const selected = pickable && sameRow(row, value);
                                    return (
                                        <tr
                                            key={i}
                                            onClick={() => pick(row)}
                                            aria-selected={pickable ? selected : undefined}
                                            className={`${pickable ? "cursor-pointer hover:bg-teal-50/60" : ""} ${selected ? "bg-teal-50 font-medium" : ""}`}
                                        >
                                            {columns.map((c) => (
                                                <td key={c.key} className="px-4 py-2.5">
                                                    {formatSurfaceDisplayValue(row[c.key])}
                                                </td>
                                            ))}
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                </div>
            );
        }
        default:
            return <div className="rounded-lg border border-dashed border-zinc-300 p-3 text-xs text-zinc-500">No renderer for “{node.kind}” yet.</div>;
    }
}
