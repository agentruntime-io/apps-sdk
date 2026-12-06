const path = require("node:path");

/**
 * Tailwind for the precompiled dist/styles.css. Colours and radii match the Console's Tailwind config; preflight
 * is off (src/styles.css has a reset scoped to .ar-app) and scripts/css.mjs scopes every selector to .ar-app.
 *
 * @type {import("tailwindcss").Config}
 */
module.exports = {
    content: [path.join(__dirname, "src/**/*.{ts,tsx}")],
    corePlugins: { preflight: false },
    // Nothing uses dark: variants; dark mode is the token set on .ar-app[data-ar-theme="dark"].
    darkMode: ["class", '[data-ar-theme="dark"]'],
    theme: {
        extend: {
            colors: {
                border: "hsl(var(--ar-border))",
                input: "hsl(var(--ar-input))",
                ring: "hsl(var(--ar-ring))",
                background: "hsl(var(--ar-background))",
                foreground: "hsl(var(--ar-foreground))",
                primary: { DEFAULT: "hsl(var(--ar-primary))", foreground: "hsl(var(--ar-primary-foreground))" },
                secondary: { DEFAULT: "hsl(var(--ar-secondary))", foreground: "hsl(var(--ar-secondary-foreground))" },
                destructive: { DEFAULT: "hsl(var(--ar-destructive))", foreground: "hsl(var(--ar-destructive-foreground))" },
                success: { DEFAULT: "hsl(var(--ar-success))", foreground: "hsl(var(--ar-success-foreground))" },
                warning: { DEFAULT: "hsl(var(--ar-warning))", foreground: "hsl(var(--ar-warning-foreground))" },
                info: { DEFAULT: "hsl(var(--ar-info))", foreground: "hsl(var(--ar-info-foreground))" },
                muted: { DEFAULT: "hsl(var(--ar-muted))", foreground: "hsl(var(--ar-muted-foreground))" },
                accent: { DEFAULT: "hsl(var(--ar-accent))", foreground: "hsl(var(--ar-accent-foreground))" },
                popover: { DEFAULT: "hsl(var(--ar-popover))", foreground: "hsl(var(--ar-popover-foreground))" },
                card: { DEFAULT: "hsl(var(--ar-card))", foreground: "hsl(var(--ar-card-foreground))" },
            },
            borderRadius: {
                lg: "var(--ar-radius)",
                md: "calc(var(--ar-radius) - 2px)",
                sm: "calc(var(--ar-radius) - 4px)",
            },
        },
    },
    plugins: [],
};
