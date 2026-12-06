/**
 * Ported from the AgentRuntime Console: the read-only helpers the running app needs.
 * Studio editing helpers (add, move, rename, duplicate…) stay in the Console.
 */
import type { SurfaceComponentNode, SurfaceViewDocument } from "@agentruntime-labs/apps-js";

export function collectNodeIds(node: SurfaceComponentNode | undefined, out = new Set<string>()): Set<string> {
    if (!node) return out;
    out.add(node.id);
    node.children?.forEach((child) => collectNodeIds(child, out));
    return out;
}

export function findNode(root: SurfaceComponentNode, nodeId: string): SurfaceComponentNode | null {
    if (root.id === nodeId) return root;
    for (const child of root.children ?? []) {
        const found = findNode(child, nodeId);
        if (found) return found;
    }
    return null;
}

export function findParent(
    root: SurfaceComponentNode,
    nodeId: string,
    parent: SurfaceComponentNode | null = null,
): SurfaceComponentNode | null {
    if (root.id === nodeId) return parent;
    for (const child of root.children ?? []) {
        const found = findParent(child, nodeId, root);
        if (found) return found;
    }
    return null;
}

export function walkNodes(node: SurfaceComponentNode, visit: (node: SurfaceComponentNode, path: string) => void, path = "root") {
    visit(node, path);
    node.children?.forEach((child, index) => walkNodes(child, visit, `${path}.children[${index}]`));
}

export function isBindValue(value: unknown): value is { bind: Record<string, unknown> } {
    return Boolean(value && typeof value === "object" && "bind" in (value as Record<string, unknown>));
}

export function parseViewDocument(raw: unknown): SurfaceViewDocument | null {
    if (!raw || typeof raw !== "object") return null;
    const doc = raw as SurfaceViewDocument;
    if (!doc.root || typeof doc.root !== "object") return null;
    return doc;
}
