/**
 * Ported from the AgentRuntime Console (2026-10-27). Behaviour is unchanged except:
 * - `components` (the registry) can replace a built-in primitive or add a kind;
 * - Link hrefs are limited to http(s), mailto, tel and relative paths;
 * - a table never draws the server's row handle (`__row_handle`) as a column;
 * - required checkboxes and switches show their mark and their "Fill this in" error (the Console shows neither);
 * - horizontal groups wrap, so a row of buttons fits a phone screen;
 * - built-ins carry `data-ar-kind` / `data-ar-id` (and some parts `data-ar-part`) as stable hooks for CSS overrides;
 * - custom primitives render inside `HostStyled`, out of reach of the package's reset.
 * Keep the two in step until the Console imports this package.
 */
import { Fragment, cloneElement, isValidElement, type KeyboardEvent, type ReactElement, type ReactNode } from "react";
import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";
import { Button } from "../ui/button";
import { HostStyled } from "../ui/hostStyled";
import { Badge, Checkbox, Input, Switch, Textarea } from "../ui/fields";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "../ui/table";
import { cn } from "../lib/cn";
import { formatSurfaceDisplayValue } from "../lib/displayValue";
import { isBindValue } from "../lib/document";
import { getEventSteps, isServerStep } from "../lib/eventSteps";
import { absoluteChildrenToFlowRows } from "../lib/layout";
import { nodeDisplayName } from "../lib/nodeNames";
import { asSurfaceFile, asSurfaceFiles } from "../lib/surfaceFileValues";
import { SurfaceFileImage, SurfaceFilePreview, SurfaceGallery } from "./SurfaceFiles";
import { ROW_CLICK_EVENT, ROW_HANDLE_KEY, rowsArePickable, sameRow } from "../lib/rowSelection";
import { safeLinkHref } from "../lib/safeUrl";
import type { ComponentRegistry, PrimitiveProps } from "./registry";

export type SurfaceRendererProps = {
    node: SurfaceComponentNode;
    interactionMode?: "editable" | "read_only" | "closed";
    designMode?: boolean;
    draft?: Record<string, unknown>;
    onDraftChange?: (componentId: string, value: unknown) => void;
    onAction?: (componentId: string, event: string, action: Record<string, unknown>) => void;
    /**
     * Preferred over onAction: receives the component so callers can run its event steps. `values` go on top of
     * the screen's values for this event only (a row click passes the row it picked).
     */
    onEvent?: (node: SurfaceComponentNode, event: string, values?: Record<string, unknown>) => void;
    /** Components whose event is running (their buttons are disabled meanwhile). */
    busyIds?: ReadonlySet<string>;
    /** Validation messages keyed by component id. */
    fieldErrors?: Record<string, string>;
    /** Custom primitives by kind; an entry replaces the built-in one or adds a new kind. */
    components?: ComponentRegistry;
};

function layoutContainerClass(kind: string, designMode: boolean, empty: boolean): string {
    if (!designMode) return "";
    const base = "rounded-md border border-dashed";
    if (kind === "Grid") return cn(base, "border-violet-400/50 bg-violet-500/5 p-2");
    if (kind === "Section") return cn(base, "border-sky-400/50 bg-sky-500/5 p-2");
    return cn(base, "border-muted-foreground/35 bg-muted/20 p-2", empty && "min-h-[3rem]");
}

function readProp<T>(value: unknown, fallback: T): T {
    if (value === undefined || value === null) return fallback;
    return value as T;
}

/**
 * Text for a display prop. A binding the server couldn't fill (no run yet, or a path that isn't there) arrives as
 * the binding itself: Studio shows its hint, a running app shows a dash instead of "[object Object]" or a hint
 * meant for the app's builder.
 */
function displayText(value: unknown, fallback: string, designMode?: boolean): string {
    if (value === undefined || value === null) return fallback;
    if (isBindValue(value) && !designMode) return "—";
    return formatSurfaceDisplayValue(value);
}

/** A media source only when it's a string; an unfilled binding would otherwise request "[object Object]". */
function sourceUrl(value: unknown): string | undefined {
    return typeof value === "string" && value.trim() ? value : undefined;
}

/**
 * A click that only changes the page (moves between screens, sets a field, shows a message) stays available on a
 * read-only or closed screen, so "Back" or "New request" still work after a run ends. Anything that reaches a
 * workflow follows the screen.
 */
function pageOnlyClick(node: SurfaceComponentNode, designMode: boolean): boolean {
    if (designMode) return false;
    const steps = getEventSteps(node, "onClick");
    return steps.length > 0 && !steps.some(isServerStep);
}

function gridColumns(value: unknown): number {
    const n = Number(value);
    return Number.isInteger(n) && n > 0 ? n : 2;
}

function buttonVariant(variant: unknown): "default" | "secondary" | "outline" | "destructive" | "ghost" {
    if (variant === "secondary" || variant === "outline" || variant === "destructive" || variant === "ghost") return variant;
    return "default";
}

function renderChildren(node: SurfaceComponentNode, props: SurfaceRendererProps) {
    return node.children?.map((child) => <SurfaceNode key={child.id} {...props} node={child} />);
}

function asRows(value: unknown): Record<string, unknown>[] {
    if (!Array.isArray(value)) return [];
    return value.filter((row): row is Record<string, unknown> => typeof row === "object" && row !== null);
}

/**
 * In design mode, tags each node's subtree (SURFACE_NODE_ATTR in lib/surfaceStudio/canvasHitTest) so the
 * canvas can select nested components; `contents` keeps the layout identical.
 */
function SurfaceNode(props: SurfaceRendererProps) {
    if (!props.designMode) return <SurfaceNodeContent {...props} />;
    return (
        <div data-surface-id={props.node.id} className="contents">
            <SurfaceNodeContent {...props} />
        </div>
    );
}

function FieldLabel({ node, htmlFor }: { node: SurfaceComponentNode; htmlFor?: string }) {
    const props = node.props ?? {};
    if (!props.label) return null;
    return (
        <label className="text-sm font-medium" htmlFor={htmlFor} data-ar-part="label">
            {String(props.label)}
            {props.required ? (
                <span className="text-destructive" aria-hidden>
                    {" "}
                    *
                </span>
            ) : null}
        </label>
    );
}

/** The required mark and the error for checkboxes and switches, which have no label above them. */
function ToggleMarks({ required, error }: { required: boolean; error?: string }) {
    return (
        <>
            {required ? (
                <span className="-ml-1.5 text-destructive" aria-hidden>
                    *
                </span>
            ) : null}
            {error ? (
                <span className="w-full text-sm font-medium text-destructive" data-ar-part="error">
                    {error}
                </span>
            ) : null}
        </>
    );
}

function FieldError({ message }: { message?: string }) {
    return message ? (
        <p className="text-sm font-medium text-destructive" data-ar-part="error">
            {message}
        </p>
    ) : null;
}

/** Hands the node to a registered custom primitive, else to the built-in one. */
function SurfaceNodeContent(rendererProps: SurfaceRendererProps) {
    const Custom = rendererProps.components?.[rendererProps.node.kind];
    if (!Custom) return <BuiltInNode {...rendererProps} />;
    const { node, interactionMode = "editable", designMode = false, draft, onDraftChange, onAction, onEvent, busyIds, fieldErrors } = rendererProps;
    // Built-ins drawn inside a custom primitive get the package's reset back (see HostStyled).
    const builtIn = (content: ReactNode) => (
        <div data-ar-builtin="" style={{ display: "contents" }}>
            {content}
        </div>
    );
    const primitive: PrimitiveProps = {
        node,
        props: node.props ?? {},
        value: draft?.[node.id],
        setValue: (value) => onDraftChange?.(node.id, value),
        emit: (event, values) => {
            if (onEvent) onEvent(node, event, values);
            else if (node.events?.[event]?.action) onAction?.(node.id, event, node.events[event].action!);
        },
        disabled: interactionMode !== "editable",
        busy: Boolean(busyIds?.has(node.id)),
        error: fieldErrors?.[node.id],
        interactionMode,
        designMode,
        children: node.children?.length ? builtIn(renderChildren(node, rendererProps)) : null,
        renderNode: (child) => <Fragment key={child.id}>{builtIn(<SurfaceNode {...rendererProps} node={child} />)}</Fragment>,
        renderDefault: () => builtIn(<BuiltInNode {...rendererProps} />),
    };
    // The package's reset skips this subtree, so the component keeps the host page's own styles (Tailwind, shadcn…).
    return (
        <HostStyled data-ar-custom={node.kind} data-ar-id={node.id}>
            <Custom {...primitive} />
        </HostStyled>
    );
}

/** The built-in primitive, tagged with stable hooks for CSS overrides: `data-ar-kind` and `data-ar-id` on its root element. */
function BuiltInNode(rendererProps: SurfaceRendererProps) {
    // BuiltInNodeContent uses no hooks, so calling it lets us tag the element it returns without a wrapper.
    const element = BuiltInNodeContent(rendererProps);
    if (!isValidElement(element)) return element;
    return cloneElement(element as ReactElement<Record<string, unknown>>, { "data-ar-kind": rendererProps.node.kind, "data-ar-id": rendererProps.node.id });
}

function BuiltInNodeContent(rendererProps: SurfaceRendererProps) {
    const { node, interactionMode = "editable", designMode = false, draft, onDraftChange, onAction, onEvent, busyIds, fieldErrors } = rendererProps;
    const props = node.props ?? {};
    const fieldError = fieldErrors?.[node.id];
    const fieldId = `surface-field-${node.id}`;
    const disabled = interactionMode !== "editable";

    switch (node.kind) {
        case "Stack": {
            const direction = readProp<string>(props.direction, "vertical");
            const gap = Number(readProp(props.gap, 12));
            const padding = Number(readProp(props.padding, 0));
            if (props.layoutMode === "absolute" && !designMode) {
                return (
                    <div className="flex w-full flex-col" style={{ padding }} data-surface-kind="Canvas">
                        {absoluteChildrenToFlowRows(node.children ?? []).map((row, rowIndex) => (
                            <div
                                key={row.items[0]?.node.id ?? rowIndex}
                                className="flex w-full flex-wrap items-start"
                                style={{ marginTop: rowIndex === 0 ? 0 : Math.max(row.gapAbove, 8) }}
                            >
                                {row.items.map((item) => (
                                    <div
                                        key={item.node.id}
                                        className="min-w-0"
                                        style={{
                                            marginLeft: `${item.offsetPct}%`,
                                            width: `${item.widthPct}%`,
                                            minWidth: `min(100%, 160px)`,
                                            minHeight: item.minHeight,
                                        }}
                                    >
                                        <SurfaceNode
                                            {...rendererProps}
                                            node={item.node}
                                        />
                                    </div>
                                ))}
                            </div>
                        ))}
                    </div>
                );
            }
            if (props.layoutMode === "absolute") {
                return (
                    <div className="relative w-full" style={{ padding, minHeight: designMode ? 120 : undefined }}>
                        {node.children?.map((child) => {
                            const layout = child.layout;
                            const style = layout
                                ? {
                                      position: "absolute" as const,
                                      left: layout.x,
                                      top: layout.y,
                                      width: layout.w,
                                      minHeight: layout.h,
                                      height: layout.h,
                                  }
                                : undefined;
                            return (
                                <div key={child.id} className="overflow-hidden" style={style}>
                                    <SurfaceNode
                                        {...rendererProps}
                                        node={child}
                                    />
                                </div>
                            );
                        })}
                    </div>
                );
            }
            return (
                <div
                    className={cn(
                        "flex w-full",
                        direction === "horizontal" ? "flex-row flex-wrap items-center" : "flex-col",
                        props.justify === "end" && "justify-end",
                        layoutContainerClass("Stack", designMode, !node.children?.length),
                    )}
                    style={{ gap, padding }}
                    data-surface-kind="Stack"
                >
                    {designMode ? (
                        <div className="pointer-events-none text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                            Stack
                        </div>
                    ) : null}
                    {node.children?.map((child) => (
                        <SurfaceNode
                            key={child.id}
                            {...rendererProps}
                            node={child}
                        />
                    ))}
                </div>
            );
        }
        case "Section":
            return (
                <section className={cn("space-y-3", layoutContainerClass("Section", designMode, !node.children?.length))} data-surface-kind="Section">
                    {props.title ? <h2 className="text-lg font-semibold">{String(props.title)}</h2> : designMode ? (
                        <h2 className="text-sm font-medium text-muted-foreground">Section</h2>
                    ) : null}
                    {node.children?.map((child) => (
                        <SurfaceNode
                            key={child.id}
                            {...rendererProps}
                            node={child}
                        />
                    ))}
                </section>
            );
        case "Text":
            return (
                <p
                    className={cn(
                        "whitespace-pre-wrap",
                        props.variant === "heading" ? "text-lg font-semibold" : "text-sm",
                        props.variant === "muted" && "text-muted-foreground",
                    )}
                >
                    {displayText(props.content, "", designMode)}
                </p>
            );
        case "Label":
            return <div className="text-sm font-medium whitespace-pre-wrap">{displayText(props.text, "", designMode)}</div>;
        case "Badge":
            return <Badge variant="secondary">{displayText(props.label, "", designMode)}</Badge>;
        case "Button": {
            const click = node.events?.onClick?.action;
            return (
                <Button
                    type="button"
                    variant={buttonVariant(props.variant)}
                    disabled={(disabled && !pageOnlyClick(node, designMode)) || props.disabled === true || Boolean(busyIds?.has(node.id))}
                    onClick={() => {
                        if (onEvent) onEvent(node, "onClick");
                        else if (click) onAction?.(node.id, "onClick", click);
                    }}
                >
                    {displayText(props.label, "Action", designMode)}
                </Button>
            );
        }
        case "TextArea": {
            const value = draft?.[node.id] ?? readProp(props.value, "");
            return (
                <div className="space-y-2">
                    <FieldLabel node={node} htmlFor={fieldId} />
                    <Textarea
                        id={fieldId}
                        rows={Number(readProp(props.rows, 3))}
                        disabled={disabled || !props.editable}
                        placeholder={props.placeholder ? String(props.placeholder) : undefined}
                        aria-invalid={fieldError ? true : undefined}
                        value={String(value ?? "")}
                        onChange={(e) => onDraftChange?.(node.id, e.target.value)}
                    />
                    <FieldError message={fieldError} />
                </div>
            );
        }
        case "Video":
            return sourceUrl(props.src) ? (
                <video className="w-full max-w-xl rounded-md border" controls={Boolean(props.controls)} src={sourceUrl(props.src)} />
            ) : designMode ? (
                <div className="flex h-full min-h-12 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
                    Video — set or bind a source URL
                </div>
            ) : null;
        case "Link":
            return (
                <a className="text-primary underline text-sm" href={safeLinkHref(readProp(props.href, "#"))} target="_blank" rel="noreferrer">
                    {displayText(props.label, "Open", designMode)}
                </a>
            );
        case "Grid":
            return (
                <div className={designMode ? "space-y-1" : undefined} data-surface-kind="Grid">
                    {designMode ? (
                        <div className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                            Grid ({gridColumns(props.columns)} cols)
                        </div>
                    ) : null}
                    <div
                        className={cn(
                            "grid gap-3",
                            layoutContainerClass("Grid", designMode, !node.children?.length),
                        )}
                        style={{ gridTemplateColumns: `repeat(${gridColumns(props.columns)}, minmax(0, 1fr))` }}
                    >
                        {renderChildren(node, rendererProps)}
                    </div>
                </div>
            );
        case "Card":
            return (
                <div className="rounded-lg border bg-card p-4 shadow-sm space-y-3">
                    {props.title ? <h3 className="font-medium">{String(props.title)}</h3> : null}
                    {renderChildren(node, rendererProps)}
                </div>
            );
        case "List":
            return <ul className="space-y-2 text-sm">{renderChildren(node, rendererProps)}</ul>;
        case "Divider":
            return <hr className="border-border" />;
        case "Metric":
            return (
                <div className="space-y-1">
                    <div className="text-xs text-muted-foreground">{displayText(props.label, "", designMode)}</div>
                    <div className="text-2xl font-semibold">{displayText(props.value, "", designMode)}</div>
                </div>
            );
        case "Image": {
            // `file` is an expanded file-column value (name, type, size, link); it wins over `src`.
            const file = asSurfaceFile(props.file);
            const alt = typeof props.alt === "string" ? props.alt : "";
            if (file) return <SurfaceFileImage file={file} alt={alt} />;
            if (sourceUrl(props.src)) return <img className="max-w-full rounded-md border" src={sourceUrl(props.src)} alt={alt} />;
            const fileBound = props.file !== undefined && props.file !== null && props.file !== "";
            return fileBound || designMode ? (
                <div className="flex h-full min-h-12 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
                    {fileBound ? "Image not available" : "Image — set or bind a file or a link"}
                </div>
            ) : null;
        }
        case "Gallery": {
            const files = asSurfaceFiles(props.files);
            if (files.length === 0) {
                return designMode ? (
                    <div className="flex h-full min-h-12 items-center justify-center rounded-md border border-dashed text-xs text-muted-foreground">
                        Gallery — bind a list of files
                    </div>
                ) : null;
            }
            return <SurfaceGallery files={files} />;
        }
        case "TextField": {
            const value = draft?.[node.id] ?? readProp(props.value, "");
            return (
                <div className="space-y-2">
                    <FieldLabel node={node} htmlFor={fieldId} />
                    <Input
                        id={fieldId}
                        type={props.inputType === "date" ? "date" : props.inputType === "number" ? "number" : "text"}
                        disabled={disabled || !props.editable}
                        placeholder={props.placeholder ? String(props.placeholder) : undefined}
                        aria-invalid={fieldError ? true : undefined}
                        value={String(value ?? "")}
                        onChange={(e) => onDraftChange?.(node.id, e.target.value)}
                    />
                    <FieldError message={fieldError} />
                </div>
            );
        }
        case "Select": {
            const value = String(draft?.[node.id] ?? readProp(props.value, ""));
            const options = Array.isArray(props.options) ? props.options : [];
            return (
                <div className="space-y-2">
                    <FieldLabel node={node} htmlFor={fieldId} />
                    <Select
                        disabled={disabled || !props.editable}
                        value={value}
                        onValueChange={(next) => onDraftChange?.(node.id, next)}
                    >
                        <SelectTrigger id={fieldId} aria-invalid={fieldError ? true : undefined}>
                            <SelectValue placeholder={String(readProp(props.placeholder, "Choose…"))} />
                        </SelectTrigger>
                        <SelectContent data-ar-part="menu">
                            {options.map((opt) => {
                                const entry = opt as { value?: string; label?: string };
                                return (
                                    <SelectItem key={entry.value ?? entry.label} value={String(entry.value ?? entry.label)} data-ar-part="option">
                                        {String(entry.label ?? entry.value)}
                                    </SelectItem>
                                );
                            })}
                        </SelectContent>
                    </Select>
                    <FieldError message={fieldError} />
                </div>
            );
        }
        case "Checkbox": {
            const checked = Boolean(draft?.[node.id] ?? props.checked);
            return (
                <label className="flex flex-wrap items-center gap-2 text-sm">
                    <Checkbox
                        checked={checked}
                        disabled={disabled || !props.editable}
                        aria-invalid={fieldError ? true : undefined}
                        onCheckedChange={(next) => onDraftChange?.(node.id, Boolean(next))}
                    />
                    {props.label ? <span>{String(props.label)}</span> : null}
                    <ToggleMarks required={props.required === true} error={fieldError} />
                </label>
            );
        }
        case "Switch": {
            const checked = Boolean(draft?.[node.id] ?? props.checked);
            return (
                <label className="flex flex-wrap items-center gap-2 text-sm">
                    <Switch
                        checked={checked}
                        disabled={disabled || !props.editable}
                        aria-invalid={fieldError ? true : undefined}
                        onCheckedChange={(next) => onDraftChange?.(node.id, next)}
                    />
                    {props.label ? <span>{String(props.label)}</span> : null}
                    <ToggleMarks required={props.required === true} error={fieldError} />
                </label>
            );
        }
        case "Table": {
            const columns = (Array.isArray(props.columns) ? props.columns : []).filter(
                (col) => (col as { key?: unknown } | null)?.key !== ROW_HANDLE_KEY,
            );
            const rows = asRows(props.rows);
            const emptyLabel = designMode && isBindValue(props.rows) ? formatSurfaceDisplayValue(props.rows) : "No rows yet";
            // Picking a row makes it the table's value; a row click then runs the table's row steps with it.
            const pickable = !designMode && rowsArePickable(node);
            const rowsDisabled = disabled || Boolean(busyIds?.has(node.id));
            const picked = draft?.[node.id];
            const pick = (row: Record<string, unknown>) => {
                if (rowsDisabled) return;
                onDraftChange?.(node.id, row);
                if (getEventSteps(node, ROW_CLICK_EVENT).length > 0) onEvent?.(node, ROW_CLICK_EVENT, { [node.id]: row });
            };
            const title = typeof props.title === "string" ? props.title.trim() : "";
            return (
                <div className="space-y-2">
                    {title ? <h3 className="text-sm font-medium">{title}</h3> : null}
                    <Table role={pickable ? "grid" : undefined} aria-label={pickable || title ? nodeDisplayName(node) : undefined}>
                        <TableHeader>
                            <TableRow>
                                {columns.map((col) => {
                                    const c = col as { key?: string; label?: string };
                                    return (
                                        <TableHead key={c.key ?? c.label} data-ar-part="header-cell">
                                            {String(c.label ?? c.key)}
                                        </TableHead>
                                    );
                                })}
                            </TableRow>
                        </TableHeader>
                        <TableBody>
                            {rows.map((row, idx) => {
                                const selected = pickable && sameRow(row, picked);
                                return (
                                    <TableRow
                                        key={idx}
                                        data-ar-part="row"
                                        {...(pickable
                                            ? {
                                                  "aria-selected": selected,
                                                  "aria-disabled": rowsDisabled || undefined,
                                                  "data-state": selected ? "selected" : undefined,
                                                  tabIndex: rowsDisabled ? -1 : 0,
                                                  onClick: () => pick(row),
                                                  onKeyDown: (e: KeyboardEvent) => {
                                                      if (e.key !== "Enter" && e.key !== " ") return;
                                                      e.preventDefault();
                                                      pick(row);
                                                  },
                                              }
                                            : {})}
                                        className={cn(
                                            pickable &&
                                                "cursor-pointer data-[state=selected]:bg-primary/10 data-[state=selected]:font-medium data-[state=selected]:shadow-[inset_3px_0_0_0_hsl(var(--ar-primary))] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
                                            pickable && rowsDisabled && "cursor-not-allowed opacity-60",
                                        )}
                                    >
                                        {columns.map((col) => {
                                            const c = col as { key?: string };
                                            return (
                                                <TableCell key={c.key} data-ar-part="cell">
                                                    {formatSurfaceDisplayValue(row[c.key ?? ""])}
                                                </TableCell>
                                            );
                                        })}
                                    </TableRow>
                                );
                            })}
                            {rows.length === 0 ? (
                                <TableRow>
                                    <TableCell colSpan={Math.max(1, columns.length)} className="py-6 text-center text-xs text-muted-foreground">
                                        {emptyLabel || "No rows yet"}
                                    </TableCell>
                                </TableRow>
                            ) : null}
                        </TableBody>
                    </Table>
                </div>
            );
        }
        case "Tabs":
            return <div className="space-y-3">{renderChildren(node, rendererProps)}</div>;
        case "IconButton": {
            const click = node.events?.onClick?.action;
            return (
                <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={(disabled && !pageOnlyClick(node, designMode)) || props.disabled === true || Boolean(busyIds?.has(node.id))}
                    onClick={() => {
                        if (onEvent) onEvent(node, "onClick");
                        else if (click) onAction?.(node.id, "onClick", click);
                    }}
                    aria-label={displayText(props.label, "Action", designMode)}
                >
                    {displayText(props.icon, "•", designMode)}
                </Button>
            );
        }
        case "FilePreview": {
            const file = asSurfaceFile(props.file);
            if (file) return <SurfaceFilePreview file={file} />;
            return (
                <div className="rounded border p-3 text-sm text-muted-foreground">
                    {displayText(props.filename ?? props.label, "File", designMode)}
                </div>
            );
        }
        default:
            return (
                <div className="rounded border border-dashed p-3 text-xs text-muted-foreground">
                    Unsupported component: {node.kind}
                </div>
            );
    }
}

export function SurfaceRenderer(props: SurfaceRendererProps) {
    return <SurfaceNode {...props} />;
}
