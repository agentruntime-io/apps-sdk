import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import autoprefixer from "autoprefixer";
import postcss from "postcss";
import tailwindcss from "tailwindcss";

export const SCOPE = ".ar-app";

/** Content the host styles itself (custom primitives, <HostStyled>), and built-ins drawn back inside it. */
export const CUSTOM = "[data-ar-custom]";
export const BUILTIN = "[data-ar-builtin]";

const here = path.dirname(fileURLToPath(import.meta.url));
const packageRoot = path.resolve(here, "..");

/** True when a selector only matches inside (or on) the app root. */
export function isScopedSelector(selector) {
    const s = selector.trim();
    return s === SCOPE || s.startsWith(`${SCOPE} `) || s.startsWith(`${SCOPE}[`) || s.startsWith(`${SCOPE}.`) || s.startsWith(`${SCOPE}:`) || s.startsWith(`:where(${SCOPE}`);
}

function scopeSelector(selector) {
    const s = selector.trim();
    if (isScopedSelector(s)) return s;
    if (s === ":root" || s === "html" || s === "body") return SCOPE;
    return `${SCOPE} ${s}`;
}

const NESTED_CUSTOM = `${CUSTOM} ${BUILTIN} ${CUSTOM}`;
const SKIP_CUSTOM = `:not(:where(${CUSTOM}, ${CUSTOM} *))`;
const SKIP_NESTED_CUSTOM = `:not(:where(${NESTED_CUSTOM}, ${NESTED_CUSTOM} *))`;

/**
 * Rewrites a scoped selector (`.ar-app button`, `.ar-app .bg-primary:hover`, `.ar-app ::before`) so the element it
 * styles is never host-styled content: anything in a [data-ar-custom] subtree is left to the host page, unless a
 * built-in was drawn back inside it ([data-ar-builtin]). Nesting deeper than custom > built-in > custom falls back to
 * skipping. :where() keeps specificity unchanged: the package's utilities still beat its reset, and the reset still
 * beats the host's element rules. Selectors on the root itself (`.ar-app`, `:where(.ar-app…)`) stay as they are.
 */
export function ownSelectors(selector) {
    if (!selector.startsWith(`${SCOPE} `)) return [selector];
    const rest = selector.slice(SCOPE.length).trim();
    const [, body = "", pseudoElement = ""] = /^(.*?)((?:::[\w-]+)?)$/.exec(rest) ?? [];
    // The exclusion goes on the subject (the last compound); a bare pseudo-element applies to any element.
    const subject = body.trim() || "*";
    return [`${SCOPE} ${subject}${SKIP_CUSTOM}${pseudoElement}`, `${SCOPE} :where(${CUSTOM} ${BUILTIN}) ${subject}${SKIP_NESTED_CUSTOM}${pseudoElement}`];
}

/**
 * PostCSS plugin: puts every selector under .ar-app (Tailwind's `*, ::before, ::after` defaults included) and
 * renames keyframes to ar-*, so nothing in the stylesheet can touch the host page; then makes every rule skip
 * host-styled content inside the root (see ownSelectors), so the package's class names (`bg-primary`…) never restyle
 * a host component that uses the same Tailwind names.
 */
export function scopeToAppRoot() {
    return {
        postcssPlugin: "agentruntime-scope-to-app-root",
        OnceExit(root) {
            const renamed = new Map();
            root.walkAtRules(/keyframes$/i, (atRule) => {
                if (atRule.params.startsWith("ar-")) return;
                renamed.set(atRule.params, `ar-${atRule.params}`);
                atRule.params = `ar-${atRule.params}`;
            });
            root.walkRules((rule) => {
                if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name)) return;
                rule.selectors = rule.selectors.map(scopeSelector).flatMap(ownSelectors);
            });
            if (renamed.size > 0) {
                root.walkDecls(/^(-webkit-)?animation(-name)?$/i, (decl) => {
                    for (const [from, to] of renamed) decl.value = decl.value.replace(new RegExp(`(^|[\\s,])${from}(?=$|[\\s,])`, "g"), `$1${to}`);
                });
            }
        },
    };
}
scopeToAppRoot.postcss = true;

/**
 * What would leak: selectors outside .ar-app, selectors that reach host-styled content inside it, and keyframes
 * without the ar- prefix. Empty when the stylesheet is clean.
 */
export function findUnscoped(css) {
    const problems = [];
    const root = postcss.parse(css);
    // Minifiers drop the space after commas inside :where(); compare without it.
    const compact = (text) => text.replace(/,\s+/g, ",");
    const skips = [compact(SKIP_CUSTOM), compact(SKIP_NESTED_CUSTOM)];
    root.walkRules((rule) => {
        if (rule.parent?.type === "atrule" && /keyframes$/i.test(rule.parent.name)) return;
        for (const selector of rule.selectors) {
            if (!isScopedSelector(selector)) problems.push(`selector: ${selector}`);
            else if (selector.startsWith(`${SCOPE} `) && !skips.some((skip) => compact(selector).includes(skip))) {
                problems.push(`reaches host-styled content: ${selector}`);
            }
        }
    });
    root.walkAtRules(/keyframes$/i, (atRule) => {
        if (!atRule.params.startsWith("ar-")) problems.push(`keyframes: ${atRule.params}`);
    });
    return problems;
}

/** Compiles src/styles.css into the scoped stylesheet (readable; the build minifies it). */
export async function compileCss() {
    const from = path.join(packageRoot, "src/styles.css");
    const input = await fs.readFile(from, "utf8");
    const result = await postcss([
        tailwindcss({ config: path.join(packageRoot, "tailwind.config.cjs") }),
        autoprefixer(),
        scopeToAppRoot(),
    ]).process(input, { from, to: path.join(packageRoot, "dist/styles.css") });
    return result.css;
}
