"use client";

export { AgentRuntimeProvider, useAgentRuntime, useOptionalAgentRuntime, type AgentRuntimeProviderProps } from "./host/provider";
export { AgentRuntimeApp, loadErrorMessage, type AgentRuntimeAppProps, type AgentRuntimeConsoleAppProps } from "./host/AgentRuntimeApp";
export { EmbeddedApp, embedErrorMessage, withoutEvents, type EmbeddedAppProps } from "./host/EmbeddedApp";
export {
    useAgentRuntimeApp,
    type AgentRuntimeAppState,
    type AppMessage,
    type AppStatus,
    type UseAgentRuntimeAppOptions,
} from "./host/useAgentRuntimeApp";
export { AppRoot, themeStyle, type AppRootProps, type AppTheme, type ColorScheme } from "./host/theme";

export { asSurfaceFile, asSurfaceFiles, formatBytes, safeLinkUrl, type SurfaceFile } from "./lib/surfaceFileValues";
export { SurfaceRenderer, type SurfaceRendererProps } from "./renderer/SurfaceRenderer";
export { BUILT_IN_KINDS, type ComponentRegistry, type PrimitiveProps } from "./renderer/registry";

export { UNSAFE_LINK_MESSAGE, emptyRequiredFields, runEventSteps, collectWorkflowInputValues, pickedRowProblem, failedStepMessage, type RunStepsResult, type StepLogEntry, type StepRunner } from "./lib/runSteps";
export { getEventConfig, getEventOptions, getEventSteps, isServerStep } from "./lib/eventSteps";
export {
    ROW_CLICK_EVENT,
    ROW_HANDLE_KEY,
    describeSelectedToken,
    parseSelectedToken,
    pickableTables,
    resolveSelectedTokens,
    rowsArePickable,
    sameRow,
    selectedRow,
    selectedRowToken,
    tableColumns,
    tablesReferencedIn,
    type PickableTable,
    type TableColumn,
} from "./lib/rowSelection";
export { collectNodeIds, findNode, findParent, isBindValue, parseViewDocument, walkNodes } from "./lib/document";
export { absoluteChildrenToFlowRows, type SurfaceFlowItem, type SurfaceFlowRow } from "./lib/layout";
export { isInputKind, kindLabel, nodeDisplayName } from "./lib/nodeNames";
export { formatSurfaceDisplayValue, isUnresolvedBindingDisplay } from "./lib/displayValue";
export { isSafeOpenUrl, safeLinkHref } from "./lib/safeUrl";

export { Button, buttonVariants, type ButtonProps } from "./ui/button";
export { Badge, Checkbox, Input, Switch, Textarea, type BadgeProps } from "./ui/fields";
export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "./ui/select";
export { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "./ui/table";
export { PortalContainerContext, usePortalContainer } from "./ui/portal";
export { HostStyled } from "./ui/hostStyled";

// The client, its transports and the app document types, so most integrators need only this package.
export * from "@agentruntime-labs/apps-js";
