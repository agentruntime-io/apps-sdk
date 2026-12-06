import { defineConfig } from "vitest/config";

export default defineConfig({
    build: {
        lib: {
            entry: "src/index.ts",
            formats: ["es", "cjs"],
            fileName: (format) => (format === "es" ? "index.js" : "index.cjs"),
        },
        sourcemap: true,
        emptyOutDir: true,
        target: "es2020",
    },
    test: {
        environment: "node",
        include: ["test/**/*.test.ts"],
    },
});
