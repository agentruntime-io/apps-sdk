/**
 * Ported from the AgentRuntime Console: `Image.file`, `FilePreview.file`, `Gallery.files`.
 * Differences: no link fetch for a file whose `url` is empty (a visitor has no file API; it shows the placeholder,
 * as the Console does for a file it cannot link), and the gallery viewer is a plain overlay, not a dialog package.
 * Keep in step with the Console.
 */
import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/cn";
import { type SurfaceFile, formatBytes, isImageSurfaceFile, safeLinkUrl, surfaceFileName } from "../lib/surfaceFileValues";
import { Button } from "../ui/button";
import { CloseIcon, DownloadIcon, FileIcon, ImageOffIcon } from "../ui/icons";

/** The file's link from the render response. Only http(s) and blob links are used: `javascript:` etc. are ignored. */
function useSurfaceFileUrl(file: SurfaceFile): string | undefined {
    return safeLinkUrl(file.url);
}

function Placeholder({ label, className }: { label: string; className?: string }) {
    return (
        <div
            role="img"
            aria-label={label}
            data-ar-part="file-placeholder"
            className={cn(
                "flex min-h-12 items-center justify-center gap-1.5 rounded-md border border-dashed bg-muted/20 px-3 py-2 text-xs text-muted-foreground",
                className,
            )}
        >
            <ImageOffIcon className="h-3.5 w-3.5 shrink-0" />
            <span>{label}</span>
        </div>
    );
}

/** `Image` with a file: the picture from its link, or a neutral placeholder for a missing or unlinked file. */
export function SurfaceFileImage({ file, alt }: { file: SurfaceFile; alt?: string }) {
    const url = useSurfaceFileUrl(file);
    const [broken, setBroken] = useState(false);
    if (file.missing) return <Placeholder label="File not available" />;
    if (!url || broken) return <Placeholder label="Image not available" />;
    return <img className="max-w-full rounded-md border" src={url} alt={alt || file.filename || ""} onError={() => setBroken(true)} />;
}

/** `FilePreview` with a file: an image inline; any other file as name, size and a download link. */
export function SurfaceFilePreview({ file }: { file: SurfaceFile }) {
    const url = useSurfaceFileUrl(file);
    const [broken, setBroken] = useState(false);
    if (file.missing) return <Placeholder label="File not available" />;
    const name = surfaceFileName(file);
    if (isImageSurfaceFile(file) && url && !broken) {
        return (
            <figure className="flex flex-col gap-1">
                <img className="max-h-96 max-w-full rounded-md border object-contain" src={url} alt={name} onError={() => setBroken(true)} />
                <figcaption className="text-xs text-muted-foreground">
                    {name}
                    {file.size_bytes ? ` · ${formatBytes(file.size_bytes)}` : ""}
                </figcaption>
            </figure>
        );
    }
    return (
        <div className="flex items-center gap-3 rounded-md border p-3 text-sm">
            <FileIcon className="h-5 w-5 shrink-0 text-muted-foreground" />
            <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium" title={name}>
                    {name}
                </span>
                {file.size_bytes ? <span className="text-xs text-muted-foreground">{formatBytes(file.size_bytes)}</span> : null}
            </div>
            {url ? (
                <a
                    href={url}
                    download={file.filename || undefined}
                    target="_blank"
                    rel="noopener noreferrer"
                    data-ar-part="file-open"
                    className="inline-flex h-8 items-center rounded-md border px-3 text-xs font-medium hover:bg-accent"
                >
                    <DownloadIcon className="mr-1.5 h-3.5 w-3.5" />
                    Download
                </a>
            ) : null}
        </div>
    );
}

function GalleryTile({ file, onOpen }: { file: SurfaceFile; onOpen: () => void }) {
    const url = useSurfaceFileUrl(file);
    const name = surfaceFileName(file);
    return (
        <Button
            type="button"
            variant="ghost"
            className="relative aspect-square h-auto w-full overflow-hidden rounded-md border p-0"
            aria-label={`Open ${name}`}
            title={name}
            onClick={onOpen}
        >
            {isImageSurfaceFile(file) && url ? (
                <img src={url} alt={name} loading="lazy" className="h-full w-full object-cover" />
            ) : (
                <span className="flex h-full w-full flex-col items-center justify-center gap-1 bg-muted/30 p-2 text-xs">
                    <FileIcon className="h-5 w-5 text-muted-foreground" />
                    <span className="max-w-full truncate">{name}</span>
                </span>
            )}
        </Button>
    );
}

function GalleryViewer({ files, index, onIndexChange, onClose }: { files: SurfaceFile[]; index: number; onIndexChange: (index: number) => void; onClose: () => void }) {
    const file = files[index];
    const url = useSurfaceFileUrl(file);
    const name = surfaceFileName(file);
    const last = files.length - 1;
    const ref = useRef<HTMLDivElement>(null);
    useEffect(() => ref.current?.focus(), []);
    return (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" data-ar-part="gallery-viewer" onClick={onClose}>
            <div
                ref={ref}
                role="dialog"
                aria-modal="true"
                aria-label={name}
                tabIndex={-1}
                className="w-full max-w-3xl space-y-3 rounded-lg border bg-background p-4 shadow-lg outline-none"
                onClick={(e) => e.stopPropagation()}
                onKeyDown={(e) => {
                    if (e.key === "Escape") onClose();
                    if (e.key === "ArrowLeft" && index > 0) onIndexChange(index - 1);
                    if (e.key === "ArrowRight" && index < last) onIndexChange(index + 1);
                }}
            >
                <div className="flex items-center justify-between gap-2">
                    <h2 className="truncate text-sm font-semibold">{name}</h2>
                    <button type="button" aria-label="Close" onClick={onClose}>
                        <CloseIcon className="h-4 w-4" />
                    </button>
                </div>
                <div className="flex items-center gap-2">
                    <Button type="button" variant="outline" size="sm" aria-label="Previous" disabled={index <= 0} onClick={() => onIndexChange(index - 1)}>
                        ‹
                    </Button>
                    <div className="flex min-h-48 min-w-0 flex-1 items-center justify-center">
                        {isImageSurfaceFile(file) && url ? (
                            <img src={url} alt={name} className="max-h-[70vh] max-w-full rounded-md object-contain" />
                        ) : (
                            <SurfaceFilePreview file={file} />
                        )}
                    </div>
                    <Button type="button" variant="outline" size="sm" aria-label="Next" disabled={index >= last} onClick={() => onIndexChange(index + 1)}>
                        ›
                    </Button>
                </div>
                <p className="text-center text-xs text-muted-foreground">
                    {index + 1} / {files.length}
                </p>
            </div>
        </div>
    );
}

/** `Gallery`: a grid of thumbnails. Clicking one opens it large with previous / next. Missing files are skipped. */
export function SurfaceGallery({ files }: { files: SurfaceFile[] }) {
    const [openIndex, setOpenIndex] = useState<number | null>(null);
    const shown = files.filter((f) => !f.missing);
    if (shown.length === 0) return null;
    return (
        <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4" data-ar-part="gallery">
                {shown.map((file, index) => (
                    <GalleryTile key={`${file.file_id}-${index}`} file={file} onOpen={() => setOpenIndex(index)} />
                ))}
            </div>
            {openIndex !== null && shown[openIndex] ? (
                <GalleryViewer files={shown} index={openIndex} onIndexChange={setOpenIndex} onClose={() => setOpenIndex(null)} />
            ) : null}
        </>
    );
}
