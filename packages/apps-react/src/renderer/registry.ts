import type { ComponentType, ReactNode } from "react";
import type { InteractionMode, SurfaceComponentNode } from "@agentruntime-labs/apps-js";

/**
 * What a custom primitive receives. It uses the same event model as the built-in ones: `emit("onClick")` runs the
 * component's steps for that event (confirm, required fields, workflow and ui steps), exactly like a Button.
 */
export type PrimitiveProps = {
    node: SurfaceComponentNode;
    /** `node.props`, never undefined. Bound values arrive already filled in by the server. */
    props: Record<string, unknown>;
    /** The component's current value on the screen (field text, picked row…), if any. */
    value: unknown;
    /** Sets the component's value; required-field checks and `{{selected.…}}` read it. */
    setValue: (value: unknown) => void;
    /** Fires one of the component's events. `values` go on top of the screen's values for this event only. */
    emit: (event: string, values?: Record<string, unknown>) => void;
    /** The screen is read-only or closed. */
    disabled: boolean;
    /** One of this component's events is running. */
    busy: boolean;
    /** Validation message, e.g. "Fill this in". */
    error?: string;
    interactionMode: InteractionMode;
    designMode: boolean;
    /** The component's children, already rendered. */
    children: ReactNode;
    /** Renders one child node (for layouts that place children themselves). */
    renderNode: (child: SurfaceComponentNode) => ReactNode;
    /** Renders the built-in primitive for this kind, e.g. to wrap it. Unknown kinds render the "Unsupported" box. */
    renderDefault: () => ReactNode;
};

/** Custom primitives by kind. An entry replaces the built-in primitive of that kind, or adds a new kind. */
export type ComponentRegistry = Record<string, ComponentType<PrimitiveProps> | undefined>;

/** Kinds the built-in renderer draws. */
export const BUILT_IN_KINDS = [
    "Stack",
    "Section",
    "Text",
    "Label",
    "Badge",
    "Button",
    "TextArea",
    "Video",
    "Link",
    "Grid",
    "Card",
    "List",
    "Divider",
    "Metric",
    "Image",
    "TextField",
    "Select",
    "Checkbox",
    "Switch",
    "Table",
    "Tabs",
    "IconButton",
    "FilePreview",
] as const;
