/**
 * The adapter: the app's primitives drawn with the project's own shadcn/ui components. Each one maps the app's
 * props and events onto a shadcn component; everything else (steps, confirm, required fields, picked rows, runs) is
 * the library's. Kinds left out (Stack, Grid, Text, Metric, Switch, Checkbox…) keep the built-in look.
 */
import type { ReactNode } from "react";
import {
    ROW_CLICK_EVENT,
    formatSurfaceDisplayValue,
    getEventSteps,
    nodeDisplayName,
    rowsArePickable,
    sameRow,
    type ComponentRegistry,
    type PrimitiveProps,
} from "@agentruntime-labs/apps-react";
import { Badge, Button, Input, Label, Select, SelectContent, SelectItem, SelectTrigger, SelectValue, Table, TableBody, TableCell, TableHead, TableHeader, TableRow, Textarea, cn } from "./ui";

const text = (value: unknown, fallback = "") => (value === undefined || value === null ? fallback : String(value));

function FieldShell({ node, error, children }: { node: PrimitiveProps["node"]; error?: string; children: ReactNode }) {
    const props = node.props ?? {};
    return (
        <div className="grid gap-2">
            {props.label ? (
                <Label htmlFor={`f-${node.id}`}>
                    {text(props.label)}
                    {props.required ? <span className="text-destructive">*</span> : null}
                </Label>
            ) : null}
            {children}
            {error ? <p className="text-destructive text-sm">{error}</p> : null}
        </div>
    );
}

function ShadcnButton({ props, emit, disabled, busy }: PrimitiveProps) {
    const variant = ["secondary", "outline", "destructive", "ghost"].includes(text(props.variant)) ? (props.variant as "secondary") : "default";
    return (
        <Button variant={variant} disabled={disabled || busy || props.disabled === true} onClick={() => emit("onClick")}>
            {busy ? <span className="size-3 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden /> : null}
            {text(props.label, "Action")}
        </Button>
    );
}

function ShadcnTextField({ node, props, value, setValue, disabled, error }: PrimitiveProps) {
    const type = props.inputType === "date" ? "date" : props.inputType === "number" ? "number" : "text";
    return (
        <FieldShell node={node} error={error}>
            <Input
                id={`f-${node.id}`}
                type={type}
                value={text(value ?? props.value)}
                placeholder={props.placeholder ? text(props.placeholder) : undefined}
                disabled={disabled || !props.editable}
                aria-invalid={error ? true : undefined}
                onChange={(e) => setValue(e.target.value)}
            />
        </FieldShell>
    );
}

function ShadcnTextArea({ node, props, value, setValue, disabled, error }: PrimitiveProps) {
    return (
        <FieldShell node={node} error={error}>
            <Textarea
                id={`f-${node.id}`}
                rows={Number(props.rows ?? 3)}
                value={text(value ?? props.value)}
                disabled={disabled || !props.editable}
                aria-invalid={error ? true : undefined}
                onChange={(e) => setValue(e.target.value)}
            />
        </FieldShell>
    );
}

function ShadcnSelect({ node, props, value, setValue, disabled, error }: PrimitiveProps) {
    const options = (Array.isArray(props.options) ? props.options : []) as { value?: string; label?: string }[];
    return (
        <FieldShell node={node} error={error}>
            <Select value={text(value ?? props.value)} onValueChange={setValue} disabled={disabled || !props.editable}>
                <SelectTrigger id={`f-${node.id}`} aria-invalid={error ? true : undefined}>
                    <SelectValue placeholder={text(props.placeholder, "Choose…")} />
                </SelectTrigger>
                <SelectContent>
                    {options.map((option) => (
                        <SelectItem key={option.value ?? option.label} value={text(option.value ?? option.label)}>
                            {text(option.label ?? option.value)}
                        </SelectItem>
                    ))}
                </SelectContent>
            </Select>
        </FieldShell>
    );
}

function ShadcnBadge({ props }: PrimitiveProps) {
    return <Badge variant="secondary">{formatSurfaceDisplayValue(props.label)}</Badge>;
}

/** Same row picking as the built-in table: the row becomes the table's value, then its row steps run with it. */
function ShadcnTable({ node, props, value, setValue, emit, disabled, busy }: PrimitiveProps) {
    const columns = (Array.isArray(props.columns) ? props.columns : []) as { key: string; label?: string }[];
    const rows = (Array.isArray(props.rows) ? props.rows : []) as Record<string, unknown>[];
    const pickable = rowsArePickable(node);
    const pick = (row: Record<string, unknown>) => {
        if (!pickable || disabled || busy) return;
        setValue(row);
        if (getEventSteps(node, ROW_CLICK_EVENT).length > 0) emit(ROW_CLICK_EVENT, { [node.id]: row });
    };
    return (
        <div className="grid gap-2">
            {props.title ? <h3 className="text-sm font-semibold">{text(props.title)}</h3> : null}
            <div className="rounded-md border">
                <Table aria-label={nodeDisplayName(node)}>
                    <TableHeader>
                        <TableRow>
                            {columns.map((col) => (
                                <TableHead key={col.key}>{col.label ?? col.key}</TableHead>
                            ))}
                        </TableRow>
                    </TableHeader>
                    <TableBody>
                        {rows.map((row, i) => {
                            const selected = pickable && sameRow(row, value);
                            return (
                                <TableRow
                                    key={i}
                                    data-state={selected ? "selected" : undefined}
                                    aria-selected={pickable ? selected : undefined}
                                    tabIndex={pickable ? 0 : undefined}
                                    className={cn(pickable && "cursor-pointer")}
                                    onClick={() => pick(row)}
                                    onKeyDown={(e) => {
                                        if (e.key === "Enter" || e.key === " ") {
                                            e.preventDefault();
                                            pick(row);
                                        }
                                    }}
                                >
                                    {columns.map((col) => (
                                        <TableCell key={col.key}>{formatSurfaceDisplayValue(row[col.key])}</TableCell>
                                    ))}
                                </TableRow>
                            );
                        })}
                    </TableBody>
                </Table>
            </div>
        </div>
    );
}

/** A kind the app adds (not a built-in), drawn with shadcn buttons. */
function ShadcnRating({ props, value, setValue, disabled }: PrimitiveProps) {
    return (
        <div className="grid gap-2">
            <Label>{text(props.label, "Rating")}</Label>
            <div className="flex gap-1" role="radiogroup" aria-label={text(props.label, "Rating")}>
                {[1, 2, 3, 4, 5].map((n) => (
                    <Button key={n} type="button" role="radio" aria-checked={value === n} size="icon" variant={typeof value === "number" && n <= value ? "default" : "outline"} disabled={disabled} onClick={() => setValue(n)}>
                        {n}
                    </Button>
                ))}
            </div>
        </div>
    );
}

export const shadcnPrimitives: ComponentRegistry = {
    Button: ShadcnButton,
    TextField: ShadcnTextField,
    TextArea: ShadcnTextArea,
    Select: ShadcnSelect,
    Badge: ShadcnBadge,
    Table: ShadcnTable,
    Rating: ShadcnRating,
};
