/**
 * Ported from the AgentRuntime Console: turning canvas positions into flowing rows at run time.
 * Canvas editing helpers (clamp, push down, overlaps, hit-testing…) stay in the Console.
 */
import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";

export type SurfaceFlowItem = {
    node: SurfaceComponentNode;
    /** Horizontal offset from the previous item (or row start), as % of the layout span. */
    offsetPct: number;
    widthPct: number;
    minHeight: number;
};

export type SurfaceFlowRow = {
    /** Vertical gap above the row, in px. */
    gapAbove: number;
    items: SurfaceFlowItem[];
};

const FLOW_MAX_ROW_GAP = 48;

/**
 * Turn canvas-positioned children into rows for the runtime renderer, so a view
 * keeps its designed order and proportions but grows with its content (tables,
 * long text) instead of overlapping or being clipped.
 */
export function absoluteChildrenToFlowRows(children: SurfaceComponentNode[]): SurfaceFlowRow[] {
    const placed = children.filter((child) => child.layout);
    const unplaced = children.filter((child) => !child.layout);
    if (placed.length === 0) {
        return unplaced.map((node) => ({ gapAbove: 0, items: [{ node, offsetPct: 0, widthPct: 100, minHeight: 0 }] }));
    }

    const sorted = [...placed].sort((a, b) => a.layout!.y - b.layout!.y || a.layout!.x - b.layout!.x);
    const minX = Math.min(...sorted.map((c) => c.layout!.x));
    const maxRight = Math.max(...sorted.map((c) => c.layout!.x + c.layout!.w));
    const span = Math.max(1, maxRight - minX);

    const groups: SurfaceComponentNode[][] = [];
    for (const child of sorted) {
        const layout = child.layout!;
        const row = groups[groups.length - 1];
        const fitsRow =
            row &&
            layout.y < Math.max(...row.map((c) => c.layout!.y + c.layout!.h)) - 8 &&
            row.every((c) => layout.x >= c.layout!.x + c.layout!.w || layout.x + layout.w <= c.layout!.x);
        if (fitsRow) row.push(child);
        else groups.push([child]);
    }

    let prevBottom: number | null = null;
    const rows: SurfaceFlowRow[] = groups.map((group) => {
        const top = Math.min(...group.map((c) => c.layout!.y));
        const bottom = Math.max(...group.map((c) => c.layout!.y + c.layout!.h));
        const gapAbove = prevBottom === null ? 0 : Math.max(0, Math.min(FLOW_MAX_ROW_GAP, top - prevBottom));
        prevBottom = bottom;
        let cursor = minX;
        const items = [...group]
            .sort((a, b) => a.layout!.x - b.layout!.x)
            .map((node) => {
                const layout = node.layout!;
                const item: SurfaceFlowItem = {
                    node,
                    offsetPct: (Math.max(0, layout.x - cursor) / span) * 100,
                    widthPct: (layout.w / span) * 100,
                    minHeight: layout.h,
                };
                cursor = layout.x + layout.w;
                return item;
            });
        return { gapAbove, items };
    });

    for (const node of unplaced) {
        rows.push({ gapAbove: 12, items: [{ node, offsetPct: 0, widthPct: 100, minHeight: 0 }] });
    }
    return rows;
}
