# AgentRuntime Apps SDK

Put an [AgentRuntime](https://agentruntime.io) **App** (a screen built in App Studio: fields, tables and buttons wired to
workflows) on your own web page.

| Package | What it is |
| --- | --- |
| [`@agentruntime-labs/apps-react`](packages/apps-react) | React components: one host component, a headless hook, the renderer, scoped styles. |
| [`@agentruntime-labs/apps-js`](packages/apps-js) | The framework-free client: transports, retries, typed errors. |

## Install

```bash
npm install @agentruntime-labs/apps-react react react-dom
```

## Show an App to signed-out visitors

```tsx
import { AgentRuntimeApp } from "@agentruntime-labs/apps-react";
import "@agentruntime-labs/apps-react/styles.css";

export function Menu({ search }: { search: string }) {
    return <AgentRuntimeApp publishableKey="ar_pk_..." appId="app_..." view="home" inputs={{ q: search }} />;
}
```

- `publishableKey` is the App's public key (`ar_pk_...`). It is safe in a web page. A secret key (`pat_...`) is refused.
- `view` is optional: without it the App's default screen is shown, else its first.
- `inputs` feeds the screen's input parameters; when they change the screen reloads (debounced) without flashing.
- `baseUrl` is optional (default `https://api.agentruntime.io`).

### Read-only for visitors

Visitors see the App's released version, read-only. Buttons, fields and rows are switched off and no workflow can be
started. The server only sends the screens, columns and values the App's owner opened to visitors.

### Allowed sites

The owner lists the sites that may show the App. A request from any other site is refused (403) and the built-in state
says so. Add your site's exact origin (for example `https://example.com`, or `http://localhost:5173` while developing).

### Errors

Failures are `EmbedError` (from `@agentruntime-labs/apps-js`) with a `code`: `invalid_key`, `origin_not_allowed`,
`not_found`, `rate_limited` (with `retryAfterSeconds`), `unavailable`, `bad_input`, `unknown`. The React component shows
a small, plain-language state for each; pass `errorFallback` or `onError` to take over.

Without React, use `createEmbedTransport({ publishableKey })` from `@agentruntime-labs/apps-js`.

## Signed-in use

The same package has the full host for signed-in users (`AgentRuntimeProvider` with a token provider, then
`<AgentRuntimeApp app="app_...">`), which also runs buttons and workflows. See the docs.

## Documentation

https://docs.agentruntime.io/platform/embed-apps (also [docs/EMBED.md](docs/EMBED.md) in this repo).

## Try the examples

```bash
pnpm install
pnpm run demo          # http://localhost:5199, with a mock app and no backend
```

The `Embed (visitors)` page needs a publishable key: copy `examples/demo/.env.example` to `examples/demo/.env.local`.

## Develop

```bash
pnpm install
pnpm check             # build, typecheck, test, build the demo
pnpm smoke             # click through the examples in Chromium
```

## Licence

[Apache-2.0](LICENSE). See [NOTICE](NOTICE).
