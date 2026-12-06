/** Ported from the AgentRuntime Console (without Studio's id suggestions). */
import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";
import { isBindValue } from "./document";

/** Plain-language kind names shown in Studio (the document keeps the technical kind). */
const KIND_LABELS: Record<string, string> = {
    Stack: "Group",
    Section: "Group box",
    Grid: "Columns",
    Text: "Text",
    Label: "Label",
    Badge: "Status tag",
    Link: "Link",
    Video: "Video",
    Table: "Table",
    TextField: "Text field",
    TextArea: "Text area",
    Select: "Dropdown",
    Checkbox: "Checkbox",
    Switch: "Switch",
    Button: "Button",
};

export function kindLabel(node: Pick<SurfaceComponentNode, "kind" | "props"> | null | undefined): string {
    if (!node) return "";
    if (node.kind === "Text" && node.props?.variant === "heading") return "Heading";
    if (node.kind === "TextField" && node.props?.inputType === "date") return "Date";
    return KIND_LABELS[node.kind] ?? node.kind;
}

function plainText(value: unknown): string {
    if (typeof value === "string") return value.trim();
    if (typeof value === "number") return String(value);
    return "";
}

/** What people call this component: its label or text, falling back to its kind. */
export function nodeDisplayName(node: SurfaceComponentNode | null | undefined): string {
    if (!node) return "";
    const props = node.props ?? {};
    for (const key of ["label", "text", "title", "content"]) {
        const value = props[key];
        if (isBindValue(value)) continue;
        const text = plainText(value);
        if (text) return text.length > 40 ? `${text.slice(0, 39)}…` : text;
    }
    return kindLabel(node);
}

const INPUT_KINDS = new Set(["TextField", "TextArea", "Select", "Checkbox", "Switch"]);

export function isInputKind(kind: string): boolean {
    return INPUT_KINDS.has(kind);
}
