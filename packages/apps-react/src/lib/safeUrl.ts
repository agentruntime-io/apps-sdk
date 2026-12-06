/**
 * Link checks. Steps and links can carry row values ({{selected.…}}, bound data), so a value like
 * `javascript:…` must never become something the page opens.
 */

/** True for an absolute http(s) URL: the only thing `ui.open_url` opens. */
export function isSafeOpenUrl(url: unknown): url is string {
    if (typeof url !== "string" || !url.trim()) return false;
    try {
        const parsed = new URL(url.trim());
        return parsed.protocol === "http:" || parsed.protocol === "https:";
    } catch {
        return false;
    }
}

const LINK_PROTOCOLS = new Set(["http:", "https:", "mailto:", "tel:"]);

/** The href a Link component may use: http(s), mailto, tel or a relative path; anything else becomes "#". */
export function safeLinkHref(href: unknown): string {
    if (typeof href !== "string" || !href.trim()) return "#";
    try {
        // The URL parser strips the whitespace and control characters browsers ignore ("java\nscript:").
        const parsed = new URL(href, "https://relative.invalid/");
        return LINK_PROTOCOLS.has(parsed.protocol) ? href : "#";
    } catch {
        return "#";
    }
}
