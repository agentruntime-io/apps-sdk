import { createContext, useContext } from "react";

/**
 * Where menus (Select) render. The app root provides an element inside `.ar-app`, so portaled content keeps the
 * app's scoped styles and theme instead of landing unstyled in the host page's <body>.
 */
export const PortalContainerContext = createContext<HTMLElement | null>(null);

export function usePortalContainer(): HTMLElement | null {
    return useContext(PortalContainerContext);
}
