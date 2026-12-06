/**
 * Clicks through every example page in Chromium (playwright-core) and checks what the sample app does: row picking,
 * the picked-row warning, links and the link check, refund with its confirm question, the run and its completion,
 * moving between screens, required fields (checkbox included), and sending the request form. Any console error or
 * page error fails the run.
 *
 *   pnpm run smoke            (from packages/agentruntime-apps: builds the packages first)
 *
 * It starts its own Vite server and clears AR_API_KEY, so the live page's proxy has no key and nothing can reach a
 * real API; the browser is also blocked from any host but this server.
 */
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright-core";
import { createServer } from "vite";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const UNSAFE_LINK = "This link can't be opened: only web addresses (http or https) are allowed.";
const MOCK_PAGES = ["dropin", "shadcn", "tailwind", "headless", "fully-headless"];

// Environment variables win over .env files in Vite: no key, no actions, whatever .env.local holds.
process.env.AR_API_KEY = "";
process.env.AR_ALLOW_ACTIONS = "false";

const server = await createServer({ root, configFile: path.join(root, "vite.config.ts"), logLevel: "error", server: { port: 5297, strictPort: false } });
await server.listen();
const base = server.resolvedUrls.local[0].replace(/\/$/, "");
const origin = new URL(base).origin;

const browser = await chromium.launch();
let failed = 0;

// Warm up: Vite pre-bundles dependencies on first load and may reload the page meanwhile.
{
    const page = await browser.newPage();
    for (const name of [...MOCK_PAGES, "live"]) await page.goto(`${base}/${name}.html`, { waitUntil: "networkidle" });
    await page.close();
}

let current = null;

/** Runs one check; a failure prints the reason and saves a screenshot to .local/ (ignored by git). */
async function check(label, fn) {
    try {
        await fn();
        console.log(`  ✓ ${label}`);
    } catch (err) {
        failed++;
        const shot = current ? path.join(root, ".local", `smoke-${current.name}-${failed}.png`) : "";
        if (current) await current.page.screenshot({ path: shot, fullPage: true }).catch(() => {});
        console.log(`  ✗ ${label}\n      ${String(err?.message ?? err).split("\n")[0]}${shot ? `\n      screenshot: ${shot}` : ""}`);
    }
}

const seen = (page, text, timeout = 4000) => page.getByText(text).first().waitFor({ state: "visible", timeout });
const logText = (page) => page.locator("aside li").allTextContents().then((items) => items.join("\n"));

async function waitForLog(page, needle, timeout = 4000) {
    const until = Date.now() + timeout;
    for (;;) {
        const text = await logText(page);
        if (text.includes(needle)) return text;
        if (Date.now() > until) throw new Error(`server log has no “${needle}”`);
        await page.waitForTimeout(100);
    }
}

async function pickRow(page, customer) {
    await page.getByText(customer, { exact: true }).first().click();
}

/** The app's own confirm dialog (built-in or the page's); the fully headless page uses window.confirm instead. */
async function answerConfirm(page) {
    const dialog = page.getByRole("alertdialog");
    try {
        await dialog.waitFor({ state: "visible", timeout: 1500 });
    } catch {
        return;
    }
    await dialog.getByRole("button").last().click();
}

async function choosePriority(page, label) {
    const field = page.getByRole("combobox", { name: /Priority/ });
    if ((await field.evaluate((el) => el.tagName)) === "SELECT") {
        await field.selectOption({ label });
        return;
    }
    await field.click();
    await page.getByRole("option", { name: label }).click();
}

async function rate(page, n) {
    const radio = page.getByRole("radio", { name: String(n), exact: true });
    if (await radio.count()) await radio.first().click();
    else await page.getByRole("button", { name: `${n} of 5` }).click();
}

for (const name of MOCK_PAGES) {
    const context = await browser.newContext();
    await context.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    const page = await context.newPage();
    const errors = [];
    page.on("pageerror", (err) => errors.push(`page error: ${err.message}`));
    page.on("console", (msg) => msg.type() === "error" && errors.push(`console error: ${msg.text()}`));
    page.on("dialog", (dialog) => dialog.accept());
    current = { name, page };
    page.setDefaultTimeout(6000);
    console.log(`${name}.html`);

    await page.goto(`${base}/${name}.html`);
    await check("loads the orders screen", () => page.getByRole("button", { name: "Refund order" }).waitFor({ timeout: 8000 }));
    await check("fits the window without sideways scrolling", async () => {
        const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
        if (scroll > width) throw new Error(`page is ${scroll}px wide in a ${width}px window`);
    });
    await check("asks to pick a row before refunding", async () => {
        await page.getByRole("button", { name: "Refund order" }).click();
        await seen(page, "Pick a row in Recent orders first.");
    });
    await check("picks a row and runs its row-click message", async () => {
        await pickRow(page, "Grace Hopper");
        await seen(page, "Picked order 1042 for Grace Hopper.");
        const selected = await page.locator('tr[aria-selected="true"]').allTextContents();
        if (!selected.some((row) => row.includes("Grace Hopper"))) throw new Error(`picked row not marked: ${JSON.stringify(selected)}`);
    });
    await check("opens the order page with the picked row's id", async () => {
        await page.getByRole("button", { name: "Open order page" }).click();
        await waitForLog(page, "open_url https://example.com/orders/1042");
    });
    await check("refuses a name as a link, with the link-check message", async () => {
        await page.getByRole("button", { name: "Test the link check" }).click();
        await seen(page, UNSAFE_LINK);
        if ((await logText(page)).includes("open_url Grace")) throw new Error("opened a non-URL");
    });
    await check("refuses the javascript: row", async () => {
        await pickRow(page, "javascript:alert('row value')");
        await page.getByRole("button", { name: "Test the link check" }).click();
        await seen(page, UNSAFE_LINK);
        if ((await logText(page)).includes("open_url javascript")) throw new Error("opened a javascript: link");
    });
    await check("refunds the picked order after the confirm question", async () => {
        await pickRow(page, "Ada Lovelace");
        await page.getByRole("button", { name: "Refund order" }).click();
        await answerConfirm(page);
        await seen(page, "Refund started for order 1041.");
        const log = await waitForLog(page, "action btnRefund.onClick");
        if (!log.includes('"order_id":1041') || !log.includes("__row_handle")) throw new Error("refund step lacks the order id or the row handle");
    });
    await check("attaches the run and sees it complete", () => seen(page, /completed/, 10000));
    await check("moves to the request screen", async () => {
        await page.getByRole("button", { name: "New request" }).last().click();
        await seen(page, "New support request");
    });
    await check("stops on empty required fields, the checkbox included", async () => {
        await page.getByRole("button", { name: "Send request" }).click();
        await page.getByText("Fill this in").nth(2).waitFor({ timeout: 4000 });
        const count = await page.getByText("Fill this in").count();
        if (count !== 3) throw new Error(`expected 3 errors (subject, priority, terms), saw ${count}`);
    });
    await check("sends the request with every value", async () => {
        await page.getByLabel(/Subject/).first().fill("Parcel arrived damaged");
        await choosePriority(page, "Urgent");
        await page.getByRole("checkbox", { name: /support terms/ }).click();
        await rate(page, 3);
        await page.getByRole("button", { name: "Send request" }).click();
        await seen(page, "Request sent. We'll be in touch.");
        const log = await waitForLog(page, "action btnSubmit.onClick");
        for (const part of ['"txtSubject":"Parcel arrived damaged"', '"ddlPriority":"urgent"', '"chkTerms":true', '"rating":3']) {
            if (!log.includes(part)) throw new Error(`sent values lack ${part}`);
        }
    });
    await check("goes back to the orders screen", async () => {
        await page.getByRole("button", { name: "Back" }).click();
        await page.getByRole("button", { name: "Refund order" }).waitFor({ timeout: 4000 });
    });
    await check("no console or page errors", async () => {
        if (errors.length) throw new Error(errors.join(" | "));
    });
    await context.close();
}

// Phone width: both screens of every page fit without sideways scrolling.
console.log("phone width (390px)");
for (const name of [...MOCK_PAGES, "index"]) {
    const context = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await context.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    current = { name: `${name}-phone`, page };
    const fits = async () => {
        const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: document.documentElement.clientWidth }));
        if (scroll > width) throw new Error(`page is ${scroll}px wide in a ${width}px window`);
    };
    await page.goto(`${base}/${name}.html`);
    if (name === "index") {
        await check(`${name}.html fits`, fits);
    } else {
        await check(`${name}.html orders screen fits`, async () => {
            await page.getByRole("button", { name: "Refund order" }).waitFor({ timeout: 8000 });
            await fits();
        });
        await check(`${name}.html request screen fits`, async () => {
            await page.getByRole("button", { name: "New request" }).last().click();
            await seen(page, "New support request");
            await fits();
        });
    }
    await context.close();
}
current = null;

// The live page: no key here, so it must show the setup steps and its proxy must refuse to forward.
{
    const context = await browser.newContext();
    await context.route("**/*", (route) => (route.request().url().startsWith(origin) ? route.continue() : route.abort()));
    const page = await context.newPage();
    page.setDefaultTimeout(6000);
    console.log("live.html");
    await page.goto(`${base}/live.html`);
    await check("shows the setup steps without a key", () => seen(page, "Connect your workspace", 8000));
    await check("proxy has no key and blocks actions", async () => {
        const info = await (await fetch(`${base}/ar-api/__info`)).json();
        if (info.keyConfigured || info.actionsAllowed) throw new Error(JSON.stringify(info));
        const action = await fetch(`${base}/ar-api/v1/surfaces/action`, { method: "POST", body: "{}" });
        if (action.status !== 401 && action.status !== 403) throw new Error(`action answered ${action.status}`);
    });
    await context.close();
}

await browser.close();
await server.close();
console.log(failed ? `\n${failed} check(s) failed` : "\nall checks passed");
process.exit(failed ? 1 : 0);
