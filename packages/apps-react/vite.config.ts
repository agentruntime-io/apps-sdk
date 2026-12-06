import path from "node:path";
import react from "@vitejs/plugin-react-swc";
import { defineConfig } from "vitest/config";
import pkg from "./package.json";

const external = [...Object.keys(pkg.peerDependencies), ...Object.keys(pkg.dependencies)];

export default defineConfig({
    plugins: [react()],
    build: {
        lib: {
            entry: "src/index.ts",
            formats: ["es", "cjs"],
            fileName: (format) => (format === "es" ? "index.js" : "index.cjs"),
        },
        sourcemap: true,
        emptyOutDir: true,
        target: "es2020",
        rollupOptions: {
            external: (id) => external.some((dep) => id === dep || id.startsWith(`${dep}/`)),
            // Bundling drops module-level directives; put "use client" back on top so Next.js treats the bundle as client code.
            output: { banner: '"use client";' },
            onwarn(warning, warn) {
                if (warning.code === "MODULE_LEVEL_DIRECTIVE") return;
                warn(warning);
            },
        },
    },
    test: {
        environment: "happy-dom",
        include: ["test/**/*.test.{ts,tsx}"],
        setupFiles: ["test/setup.ts"],
        alias: {
            "@agentruntime-labs/apps-js": path.resolve(__dirname, "../apps-js/src/index.ts"),
        },
    },
});
