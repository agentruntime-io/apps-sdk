import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { transform } from "esbuild";
import { compileCss, findUnscoped } from "./css.mjs";

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../dist/styles.css");
const css = await compileCss();
const problems = findUnscoped(css);
if (problems.length > 0) {
    console.error(`styles.css would leak:\n  ${problems.join("\n  ")}`);
    process.exit(1);
}
const minified = (await transform(css, { loader: "css", minify: true, target: ["chrome100", "firefox100", "safari15"] })).code;
// Check the minified output too: the minifier must not merge selectors back into something unscoped.
const afterMinify = findUnscoped(minified);
if (afterMinify.length > 0) {
    console.error(`minified styles.css would leak:\n  ${afterMinify.join("\n  ")}`);
    process.exit(1);
}
await fs.mkdir(path.dirname(out), { recursive: true });
await fs.writeFile(out, minified);
console.log(`dist/styles.css: ${(minified.length / 1024).toFixed(1)} kB minified, every rule scoped to .ar-app and skipping host-styled content`);
