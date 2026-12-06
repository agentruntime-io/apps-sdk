import { useState, type CSSProperties, type HTMLAttributes } from "react";
import { cn } from "../lib/cn";
import { PortalContainerContext } from "../ui/portal";

/**
 * Theme tokens. Colours are HSL triplets without `hsl()`, as in the Console ("222.2 47.4% 11.2%"); `radius` is a
 * length; `fontFamily` a font stack (the app inherits the host page's font by default).
 */
export type AppTheme = Partial<{
    background: string;
    foreground: string;
    card: string;
    cardForeground: string;
    popover: string;
    popoverForeground: string;
    primary: string;
    primaryForeground: string;
    secondary: string;
    secondaryForeground: string;
    muted: string;
    mutedForeground: string;
    accent: string;
    accentForeground: string;
    destructive: string;
    destructiveForeground: string;
    success: string;
    successForeground: string;
    warning: string;
    warningForeground: string;
    info: string;
    infoForeground: string;
    border: string;
    input: string;
    ring: string;
    radius: string;
    fontFamily: string;
}>;

/** "system" follows the visitor's OS setting. */
export type ColorScheme = "light" | "dark" | "system";

/**
 * The CSS variables for `theme`, for the app root's inline style. They are namespaced (`--ar-primary`, not
 * `--primary`), so a host page's shadcn tokens and the app's never override each other.
 */
export function themeStyle(theme: AppTheme | undefined): CSSProperties {
    const style: Record<string, string> = {};
    for (const [key, value] of Object.entries(theme ?? {})) {
        if (typeof value !== "string" || !value.trim()) continue;
        const name = `--ar-${key.replace(/[A-Z]/g, (c) => `-${c.toLowerCase()}`)}`;
        style[name] = value;
    }
    return style as CSSProperties;
}

export type AppRootProps = HTMLAttributes<HTMLDivElement> & {
    theme?: AppTheme;
    colorScheme?: ColorScheme;
};

/**
 * The `.ar-app` element every rule of the package's CSS is scoped to. It carries the theme variables and holds the
 * container menus portal into. Use it to wrap a custom host built on `useAgentRuntimeApp` + `SurfaceRenderer`.
 */
export function AppRoot({ theme, colorScheme = "light", className, style, children, ...rest }: AppRootProps) {
    const [portal, setPortal] = useState<HTMLDivElement | null>(null);
    return (
        <div {...rest} className={cn("ar-app", className)} data-ar-theme={colorScheme} style={{ ...themeStyle(theme), ...style }}>
            <PortalContainerContext.Provider value={portal}>{children}</PortalContainerContext.Provider>
            <div ref={setPortal} className="ar-portal" data-ar-portal="" />
        </div>
    );
}
