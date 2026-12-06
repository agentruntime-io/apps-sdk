import type { HTMLAttributes } from "react";

/**
 * Marks content inside an app that the host page styles itself: the package's scoped reset skips this element
 * and everything in it, so components written for the host's own CSS (Tailwind, shadcn, a design system) look
 * the same inside an app as outside. Custom primitives from the registry are wrapped in it automatically; wrap
 * anything else you render inside `<AppRoot>` yourself (toasts, dialogs, your own chrome). `display: contents`
 * keeps it out of the layout.
 */
export function HostStyled({ style, children, ...rest }: HTMLAttributes<HTMLDivElement> & { "data-ar-custom"?: string; "data-ar-id"?: string }) {
    return (
        <div data-ar-custom="" {...rest} style={{ display: "contents", ...style }}>
            {children}
        </div>
    );
}
