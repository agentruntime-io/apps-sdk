export declare const SCOPE: ".ar-app";
export declare function isScopedSelector(selector: string): boolean;
export declare function scopeToAppRoot(): { postcssPlugin: string; OnceExit(root: unknown): void };
export declare function findUnscoped(css: string): string[];
export declare function compileCss(): Promise<string>;
export declare const CUSTOM: "[data-ar-custom]";
export declare const BUILTIN: "[data-ar-builtin]";
export declare function ownSelectors(selector: string): string[];
