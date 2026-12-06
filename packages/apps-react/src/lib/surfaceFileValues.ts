/**
 * Ported from the AgentRuntime Console: file values, safe links and file sizes. Keep in step with the Console.
 */

/**
 * A file as the render response carries it for `Image.file`, `FilePreview.file` and `Gallery.files`
 * (an expanded file-column value): name, type, size and a short-lived link, or `{file_id, missing: true}`.
 */
export type SurfaceFile = {
    file_id: string;
    filename?: string;
    mime_type?: string;
    size_bytes?: number;
    url?: string;
    expires_at?: string;
    missing?: boolean;
};

/** The file object in a prop value, or null when the value is not one (empty, a plain id, an unresolved binding...). */
export function asSurfaceFile(value: unknown): SurfaceFile | null {
    if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
    const id = (value as { file_id?: unknown }).file_id;
    return typeof id === "string" && id !== "" ? (value as SurfaceFile) : null;
}

/** The file objects in a list prop (anything else in the list is skipped); not a list gives []. */
export function asSurfaceFiles(value: unknown): SurfaceFile[] {
    if (!Array.isArray(value)) return [];
    return value.map(asSurfaceFile).filter((f): f is SurfaceFile => f !== null);
}

export function isImageSurfaceFile(file: SurfaceFile): boolean {
    return !file.missing && (file.mime_type ?? "").toLowerCase().startsWith("image/");
}

export function surfaceFileName(file: SurfaceFile): string {
    return file.filename || "File";
}

/**
 * A link that may go into `href` / `src`: an http(s) or blob address, absolute or relative to this page. Anything
 * else (`javascript:`, `data:`, `vbscript:`, garbage) gives `undefined`. A file object's `url` is never trusted as is.
 */
export function safeLinkUrl(value: string | null | undefined): string | undefined {
    const trimmed = typeof value === "string" ? value.trim() : "";
    if (!trimmed) return undefined;
    try {
        const base = typeof window !== "undefined" ? window.location.origin : "http://localhost";
        const url = new URL(trimmed, base);
        if (url.protocol === "https:" || url.protocol === "http:" || url.protocol === "blob:") return url.href;
        return undefined;
    } catch {
        return undefined;
    }
}

/** A file size for people: 812 B, 79.3 KB, 4.0 MB. Empty when the size is unknown. */
export function formatBytes(bytes: number | undefined | null): string {
    if (typeof bytes !== "number" || !Number.isFinite(bytes) || bytes < 0) return "";
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    return `${(bytes / (1024 * 1024 * 1024)).toFixed(1)} GB`;
}
