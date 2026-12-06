# @agentruntime-labs/apps-react

React components for embedding [AgentRuntime](https://agentruntime.io) Apps on your own pages.

```bash
npm install @agentruntime-labs/apps-react react react-dom
```

## Show an App to signed-out visitors (read-only)

```tsx
import { AgentRuntimeApp } from "@agentruntime-labs/apps-react";
import "@agentruntime-labs/apps-react/styles.css";

export function Menu({ search }: { search: string }) {
    return <AgentRuntimeApp publishableKey="ar_pk_..." appId="app_..." inputs={{ q: search }} />;
}
```

| Prop | Notes |
| --- | --- |
| `publishableKey` | Required, `ar_pk_...`. Safe in a page. A secret key (`pat_...`) is refused. |
| `appId` | Required. |
| `view` | Screen to show; default: the App's default screen, else its first. |
| `inputs` | Values for the screen's input parameters; changes reload the screen (debounced). |
| `baseUrl` | Default `https://api.agentruntime.io`. |

Visitors get a read-only screen: buttons, fields and rows are switched off, and nothing can start a workflow. The site
must be on the App's allowed-sites list, or the built-in state says "This site isn't allowed to show this app". Other
built-in states: invalid key, not found, too many requests (with a retry hint), temporarily unavailable.

Styles are scoped under `.ar-app` and don't touch your page. The package also has the signed-in host
(`AgentRuntimeProvider` + `<AgentRuntimeApp app="...">`), a headless hook and the renderer.

Docs: https://docs.agentruntime.io/platform/embed-apps

Licence: Apache-2.0.
