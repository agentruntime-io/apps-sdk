// @vitest-environment node
/**
 * Real-browser cascade checks (Chromium via playwright-core): the package's CSS next to a host page's own CSS.
 * happy-dom can't be used here: it doesn't resolve `:not(:where(…))` selectors correctly.
 * Skipped, with a warning, when Playwright's Chromium isn't installed (`npx playwright-core install chromium`).
 */
import { renderToStaticMarkup } from "react-dom/server";
import postcss from "postcss";
import tailwindcss from "tailwindcss";
import { chromium, type Browser, type Page } from "playwright-core";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import type { SurfaceComponentNode } from "@agentruntime-labs/apps-js";
import { AppRoot, HostStyled, SurfaceRenderer, type PrimitiveProps } from "../src";
import { compileCss } from "../scripts/css.mjs";

/** A shadcn/ui button, as an integrator's codebase has it. */
const SHADCN_BUTTON =
    "inline-flex items-center justify-center rounded-md border border-input bg-primary px-4 py-2 text-sm font-medium text-primary-foreground shadow-sm hover:bg-primary/90";

function ShadcnButton({ props, emit }: PrimitiveProps) {
    return (
        <button type="button" className={SHADCN_BUTTON} data-probe="custom" onClick={() => emit("onClick")}>
            {String(props.label)}
        </button>
    );
}

/** A custom container that draws its children itself: they are built-ins again. */
function Panel({ children }: PrimitiveProps) {
    return <div className="rounded-lg border p-4">{children}</div>;
}

const screen: SurfaceComponentNode = {
    id: "page_root",
    kind: "Stack",
    children: [
        { id: "custom_btn", kind: "ShadcnButton", props: { label: "Theirs" } },
        { id: "builtin_btn", kind: "Button", props: { label: "Ours" } },
        { id: "panel", kind: "Panel", children: [{ id: "inner_btn", kind: "Button", props: { label: "Ours inside theirs" } }] },
        { id: "orders", kind: "Table", props: { columns: [{ key: "id", label: "Id" }], rows: [{ id: 1 }] } },
    ],
};

const appMarkup = renderToStaticMarkup(
    <AppRoot>
        <SurfaceRenderer node={screen} components={{ ShadcnButton, Panel }} />
        {/* Host markup put straight into the app, without and with HostStyled. */}
        <button type="button" className={SHADCN_BUTTON} data-probe="bare">
            Bare
        </button>
        <HostStyled>
            <button type="button" className={SHADCN_BUTTON} data-probe="wrapped">
                Wrapped
            </button>
        </HostStyled>
    </AppRoot>,
);

const outsideMarkup = `<button type="button" class="${SHADCN_BUTTON}" data-probe="outside">Outside</button>`;

/** The host page's Tailwind (v3, preflight on) with shadcn's theme, built from the markup above. */
async function hostTailwindCss(): Promise<string> {
    const input = "@tailwind base; @tailwind components; @tailwind utilities;";
    const result = await postcss([
        tailwindcss({
            content: [{ raw: SHADCN_BUTTON + " rounded-lg border p-4", extension: "html" }],
            theme: {
                extend: {
                    colors: {
                        border: "hsl(var(--border))",
                        input: "hsl(var(--input))",
                        primary: { DEFAULT: "hsl(var(--primary))", foreground: "hsl(var(--primary-foreground))" },
                    },
                    borderRadius: { lg: "var(--radius)", md: "calc(var(--radius) - 2px)" },
                },
            },
        }),
    ]).process(input, { from: undefined });
    const tokens = ":root { --primary: 262 83% 58%; --primary-foreground: 0 0% 100%; --border: 30 20% 80%; --input: 30 20% 70%; --radius: 0.75rem; }";
    return `${tokens}\n${result.css}`;
}

const HOSTILE_CSS = `
    body { font-family: Georgia, serif; }
    button { padding: 20px; border: 3px dashed rgb(255, 0, 0); background: rgb(255, 0, 0); font-size: 20px; }
    table td { border: 2px solid rgb(255, 0, 0); padding: 30px; }
    :root { --primary: 0 100% 50%; }
`;

const PROPS = ["background-color", "color", "padding-left", "padding-top", "border-top-width", "border-top-style", "border-top-color", "border-top-left-radius", "font-size", "box-shadow"];

type Styles = Record<string, string>;

async function stylesOf(page: Page, probe: string): Promise<Styles> {
    return page.evaluate(
        ([selector, props]) => {
            const el = document.querySelector(selector as string);
            if (!el) throw new Error(`missing ${selector}`);
            const cs = getComputedStyle(el);
            return Object.fromEntries((props as string[]).map((p) => [p, cs.getPropertyValue(p)]));
        },
        [probe, PROPS],
    );
}

let browser: Browser | null = null;
let ourCss = "";
let hostCss = "";

beforeAll(async () => {
    browser = await chromium.launch().catch((err) => {
        console.warn(`Skipping real-browser CSS checks: ${String(err).split("\n")[0]}`);
        return null;
    });
    [ourCss, hostCss] = await Promise.all([compileCss(), hostTailwindCss()]);
}, 120_000);

afterAll(async () => {
    await browser?.close();
});

async function open(styles: string[]): Promise<Page> {
    const page = await browser!.newPage();
    await page.setContent(`<!doctype html><html><head>${styles.map((css) => `<style>${css}</style>`).join("")}</head><body>${outsideMarkup}${appMarkup}</body></html>`);
    return page;
}

const hostSetups: [string, () => string[]][] = [
    ["a Tailwind v3 host, its CSS before ours", () => [hostCss, ourCss]],
    ["a Tailwind v3 host, its CSS after ours", () => [ourCss, hostCss]],
    // Tailwind v4 puts preflight and utilities in cascade layers, which lose to any unlayered rule.
    ["a layered (Tailwind v4-style) host", () => [`@layer base, utilities;\n@layer utilities {\n${hostCss}\n}`, ourCss]],
];

describe.each(hostSetups)("in a real browser, on %s", (_, styles) => {
    it("draws custom primitives and HostStyled content exactly as the host does outside the app", async ({ skip }) => {
        if (!browser) skip();
        const page = await open(styles());
        const outside = await stylesOf(page, '[data-probe="outside"]');
        expect(outside["background-color"]).toBe("rgb(124, 59, 237)"); // the host's --primary (262 83% 58%)
        expect(await stylesOf(page, '[data-probe="custom"]')).toEqual(outside);
        expect(await stylesOf(page, '[data-probe="wrapped"]')).toEqual(outside);
        await page.close();
    });

    it("keeps the app's own look, whatever the host's --primary", async ({ skip }) => {
        if (!browser) skip();
        const page = await open(styles());
        const ours = await stylesOf(page, '[data-ar-id="builtin_btn"]');
        expect(ours["background-color"]).toBe("rgb(15, 23, 42)"); // the app's --ar-primary (222.2 47.4% 11.2%)
        expect(ours["padding-left"]).toBe("16px");
        // A built-in drawn inside a custom container gets the app's look back.
        expect(await stylesOf(page, '[data-ar-id="inner_btn"]')).toEqual(ours);
        await page.close();
    });
});

describe("in a real browser, on a hostile host page", () => {
    it("keeps the host's element rules out of built-ins, and leaves host-styled content to the host", async ({ skip }) => {
        if (!browser) skip();
        const page = await open([HOSTILE_CSS, ourCss]);
        const ours = await stylesOf(page, '[data-ar-id="builtin_btn"]');
        expect(ours).toMatchObject({ "background-color": "rgb(15, 23, 42)", "border-top-width": "0px", "padding-left": "16px", "font-size": "14px" });
        expect((await stylesOf(page, '[data-ar-id="inner_btn"]'))["border-top-width"]).toBe("0px");
        const cell = await stylesOf(page, '[data-ar-part="cell"]');
        expect(cell).toMatchObject({ "border-top-width": "0px", "padding-left": "16px" });
        // HostStyled content gets the host's rules, as it would outside the app.
        expect((await stylesOf(page, '[data-probe="wrapped"]'))["border-top-style"]).toBe("dashed");
        await page.close();
    });

    it("shows why HostStyled matters: bare host markup inside the app takes the app's styles", async ({ skip }) => {
        if (!browser) skip();
        const page = await open([hostCss, ourCss]);
        // Same class names (bg-primary), the app's meaning: its --ar-primary, not the host's --primary.
        expect((await stylesOf(page, '[data-probe="bare"]'))["background-color"]).toBe("rgb(15, 23, 42)");
        await page.close();
    });
});
