import { resolve } from "node:path";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react-swc";
import { defineConfig, loadEnv } from "vite";
import { liveApi, liveApiSettings } from "./live-api";

const pages = ["index", "dropin", "shadcn", "tailwind", "headless", "fully-headless", "live", "embed"];

// The examples use the packages' built output (dist/), exactly as an integrator would. Run `pnpm build` first.
// Tailwind v4 only runs on the pages that import a Tailwind stylesheet (shadcn, tailwind, headless, fully-headless, live).
export default defineConfig(({ mode }) => ({
    // "" loads every variable from .env files, not only VITE_ ones; the AR_* settings stay on this side (live-api.ts).
    plugins: [react(), tailwindcss(), liveApi(liveApiSettings(loadEnv(mode, __dirname, "")))],
    server: { port: 5199, strictPort: false },
    build: {
        rollupOptions: {
            input: Object.fromEntries(pages.map((page) => [page, resolve(__dirname, `${page}.html`)])),
        },
    },
}));
