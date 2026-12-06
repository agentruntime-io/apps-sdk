// @vitest-environment node
import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { compileCss, findUnscoped, ownSelectors } from "../scripts/css.mjs";

describe("precompiled CSS", () => {
    it("keeps every rule and keyframe inside .ar-app", { timeout: 60_000 }, async () => {
        const css = await compileCss();
        expect(findUnscoped(css)).toEqual([]);
        // No global reset, no :root/html/body rules, no unprefixed keyframes.
        expect(css).not.toMatch(/(^|[\s,}])(:root|html|body)\s*[,{]/);
        expect(css).not.toMatch(/(^|})\s*\*\s*,/);
        expect(css).toMatch(/@keyframes ar-pulse/);
        // Tailwind's preflight (which starts with `html, :host`) is off.
        expect(css).not.toContain(":host");
        // Tokens sit on the root (light, dark, system), with zero specificity.
        expect(css).toContain(":where(.ar-app) {");
        expect(css).toContain(':where(.ar-app[data-ar-theme="dark"])');
        expect(css).toMatch(/prefers-color-scheme: dark[\s\S]*:where\(\.ar-app\[data-ar-theme="system"\]\)/);
        // Utilities the renderer uses made it in, scoped.
        expect(css).toContain(".ar-app .bg-primary");
        expect(css).toContain(".ar-app .data-\\[state\\=selected\\]\\:bg-primary\\/10[data-state=\"selected\"]");
    });

    it("flags selectors that escape the root or reach host-styled content", () => {
        const [own] = ownSelectors(".ar-app .x");
        expect(findUnscoped(`${own}{} :where(.ar-app){} .ar-app{} .ar-app[data-ar-theme=dark]{}`)).toEqual([]);
        expect(findUnscoped(`button{} ${own}{} .ar-app .x{} *, ::before{} @keyframes spin{from{opacity:0}}`)).toEqual([
            "selector: button",
            "reaches host-styled content: .ar-app .x",
            "selector: *",
            "selector: ::before",
            "keyframes: spin",
        ]);
    });

    it("skips host-styled content on the element a rule styles, and lets built-ins drawn inside it back in", () => {
        expect(ownSelectors(".ar-app .space-y-3 > :not([hidden]) ~ :not([hidden])")).toEqual([
            ".ar-app .space-y-3 > :not([hidden]) ~ :not([hidden]):not(:where([data-ar-custom], [data-ar-custom] *))",
            ".ar-app :where([data-ar-custom] [data-ar-builtin]) .space-y-3 > :not([hidden]) ~ :not([hidden]):not(:where([data-ar-custom] [data-ar-builtin] [data-ar-custom], [data-ar-custom] [data-ar-builtin] [data-ar-custom] *))",
        ]);
        expect(ownSelectors(".ar-app ::before")[0]).toBe(".ar-app *:not(:where([data-ar-custom], [data-ar-custom] *))::before");
        expect(ownSelectors(".ar-app input::placeholder")[0]).toBe(".ar-app input:not(:where([data-ar-custom], [data-ar-custom] *))::placeholder");
        expect(ownSelectors(":where(.ar-app)")).toEqual([":where(.ar-app)"]);
        expect(ownSelectors(".ar-app")).toEqual([".ar-app"]);
    });

    it("copies the Console's light and dark token values", () => {
        const source = readFileSync(path.resolve(__dirname, "../src/styles.css"), "utf8");
        expect(source).toContain("--ar-primary: 222.2 47.4% 11.2%;");
        expect(source).toContain("--ar-primary: 210 40% 98%;");
    });
});
