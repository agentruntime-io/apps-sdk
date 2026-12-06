import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";
import { SurfaceRenderer, formatBytes, safeLinkUrl } from "../src";
import { stack } from "./fixtures";

const png = (n: number, extra: Record<string, unknown> = {}) => ({
    file_id: `f${n}`,
    filename: `pic${n}.png`,
    mime_type: "image/png",
    size_bytes: 2048,
    url: `https://files.example.test/pic${n}.png?sig=abc`,
    expires_at: "2026-12-07T00:00:00Z",
    ...extra,
});

const show = (node: SurfaceComponentNode) => render(<SurfaceRenderer node={stack([node])} interactionMode="read_only" />);

describe("file-bound Image", () => {
    it("renders an img with the file's url", () => {
        show({ id: "i", kind: "Image", props: { file: png(1), alt: "A pic" } });
        const img = screen.getByRole("img", { name: "A pic" }) as HTMLImageElement;
        expect(img.getAttribute("src")).toBe("https://files.example.test/pic1.png?sig=abc");
    });

    it("never uses a javascript: url; shows the placeholder", () => {
        const { container } = show({ id: "i", kind: "Image", props: { file: png(1, { url: "javascript:alert(1)" }) } });
        expect(container.querySelector("img")).toBeNull();
        expect(screen.getByRole("img", { name: "Image not available" })).toBeTruthy();
    });

    it("shows the placeholder for an empty url (local storage)", () => {
        const { container } = show({ id: "i", kind: "Image", props: { file: png(1, { url: "" }) } });
        expect(container.querySelector("img")).toBeNull();
        expect(screen.getByRole("img", { name: "Image not available" })).toBeTruthy();
    });

    it("shows the placeholder for a missing file", () => {
        show({ id: "i", kind: "Image", props: { file: { file_id: "gone", missing: true } } });
        expect(screen.getByRole("img", { name: "File not available" })).toBeTruthy();
    });

    it("shows the placeholder for a file value that is not a file object, and still supports src", () => {
        const { container, unmount } = show({ id: "i", kind: "Image", props: { file: "just-an-id" } });
        expect(screen.getByText("Image not available")).toBeTruthy();
        unmount();
        show({ id: "i2", kind: "Image", props: { src: "https://x.example.test/a.png", alt: "plain" } });
        expect(screen.getByAltText("plain").getAttribute("src")).toBe("https://x.example.test/a.png");
        expect(container).toBeTruthy();
    });
});

describe("Gallery", () => {
    it("renders one image per file and skips missing ones", () => {
        const { container } = show({ id: "g", kind: "Gallery", props: { files: [png(1), png(2), png(3), { file_id: "gone", missing: true }] } });
        expect(container.querySelectorAll("img")).toHaveLength(3);
    });

    it("does not use an unsafe url", () => {
        const { container } = show({ id: "g", kind: "Gallery", props: { files: [png(1), png(2, { url: "javascript:alert(1)" })] } });
        expect(container.querySelectorAll("img")).toHaveLength(1);
    });

    it("opens a file large and moves with next and previous", () => {
        show({ id: "g", kind: "Gallery", props: { files: [png(1), png(2)] } });
        fireEvent.click(screen.getByRole("button", { name: "Open pic1.png" }));
        const dialog = screen.getByRole("dialog");
        expect(dialog.textContent).toContain("1 / 2");
        fireEvent.click(screen.getByRole("button", { name: "Next" }));
        expect(screen.getByRole("dialog").textContent).toContain("2 / 2");
        fireEvent.click(screen.getByRole("button", { name: "Close" }));
        expect(screen.queryByRole("dialog")).toBeNull();
    });

    it("renders nothing for an empty list", () => {
        const { container } = show({ id: "g", kind: "Gallery", props: { files: [] } });
        expect(container.querySelector('[data-ar-part="gallery"]')).toBeNull();
        expect(screen.queryByText(/Unsupported component/)).toBeNull();
    });
});

describe("FilePreview", () => {
    it("shows name, size and an open link for a document", () => {
        show({
            id: "p",
            kind: "FilePreview",
            props: { file: { file_id: "d1", filename: "terms.pdf", mime_type: "application/pdf", size_bytes: 81234, url: "https://files.example.test/terms.pdf" } },
        });
        expect(screen.getByText("terms.pdf")).toBeTruthy();
        expect(screen.getByText("79.3 KB")).toBeTruthy();
        const link = screen.getByRole("link", { name: /download/i }) as HTMLAnchorElement;
        expect(link.getAttribute("href")).toBe("https://files.example.test/terms.pdf");
        expect(link.getAttribute("rel")).toContain("noopener");
    });

    it("has no link for an unsafe url", () => {
        show({ id: "p", kind: "FilePreview", props: { file: { file_id: "d1", filename: "x.pdf", mime_type: "application/pdf", url: "javascript:alert(1)" } } });
        expect(screen.getByText("x.pdf")).toBeTruthy();
        expect(screen.queryByRole("link")).toBeNull();
    });

    it("shows an image file inline with its caption", () => {
        show({ id: "p", kind: "FilePreview", props: { file: png(1) } });
        expect(screen.getByRole("img", { name: "pic1.png" })).toBeTruthy();
        expect(screen.getByText(/pic1\.png · 2\.0 KB/)).toBeTruthy();
    });

    it("shows the placeholder for a missing file", () => {
        show({ id: "p", kind: "FilePreview", props: { file: { file_id: "gone", missing: true } } });
        expect(screen.getByRole("img", { name: "File not available" })).toBeTruthy();
    });
});

describe("file helpers", () => {
    it("safeLinkUrl allows http(s) and blob only", () => {
        expect(safeLinkUrl("https://a.example.test/x")).toBe("https://a.example.test/x");
        expect(safeLinkUrl("blob:https://a.example.test/1")).toBeTruthy();
        for (const bad of ["javascript:alert(1)", " JaVaScRiPt:alert(1)", "data:text/html,x", "vbscript:x", "", undefined]) {
            expect(safeLinkUrl(bad)).toBeUndefined();
        }
    });
    it("formatBytes", () => {
        expect(formatBytes(812)).toBe("812 B");
        expect(formatBytes(undefined)).toBe("");
    });
});
