/**
 * Ported from the AgentRuntime Console: reading a component's event steps and options.
 * The step types live in @agentruntime-labs/apps-js. Studio editing helpers (setEventSteps, newStep, describeStep…)
 * stay in the Console.
 */
import type { SurfaceComponentNode, SurfaceEventConfig, SurfaceEventOptions, SurfaceStep } from "@agentruntime-labs/apps-js";

export function isServerStep(step: SurfaceStep): boolean {
    return step.type.startsWith("workflow.");
}

function isStep(value: unknown): value is SurfaceStep {
    return Boolean(value && typeof value === "object" && typeof (value as { type?: unknown }).type === "string");
}

export function getEventConfig(node: SurfaceComponentNode | null | undefined, event = "onClick"): SurfaceEventConfig {
    const raw = (node?.events as Record<string, SurfaceEventConfig> | undefined)?.[event];
    return raw && typeof raw === "object" ? raw : {};
}

/** Steps for an event, reading both the step list and the older single `action`. */
export function getEventSteps(node: SurfaceComponentNode | null | undefined, event = "onClick"): SurfaceStep[] {
    const config = getEventConfig(node, event);
    if (Array.isArray(config.steps)) return config.steps.filter(isStep);
    if (isStep(config.action)) return [config.action];
    return [];
}

export function getEventOptions(node: SurfaceComponentNode | null | undefined, event = "onClick"): Required<
    Pick<SurfaceEventOptions, "require_valid" | "disable_while_running">
> &
    SurfaceEventOptions {
    const options = getEventConfig(node, event).options ?? {};
    return {
        ...options,
        require_valid: options.require_valid ?? true,
        disable_while_running: options.disable_while_running ?? true,
    };
}
