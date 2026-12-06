# Embedding an App for signed-out visitors

Show an AgentRuntime App on any web page, read-only, to people who aren't signed in. The page needs one **publishable
key** (`ar_pk_...`), which is safe to put in HTML or JavaScript. No backend of your own is needed.

> Built against the public embed API (`/v1/embed/*`). Licence: Apache-2.0.

## What visitors get

- The released (shared) version of one App, one screen at a time.
- Only the screens, query columns and values the owner opened to visitors.
- **Read-only.** Buttons, fields and table rows are switched off, and no workflow can start. The server removes every
  event from what it sends, and the library never sends an action (`action` and `subscribeRun` refuse with a "not
  available to visitors" error).

## Install

```bash
npm install @agentruntime-labs/apps-react react react-dom
```

(`@agentruntime-labs/apps-js` comes with it; it can be used on its own for a non-React page.)

## Use

```tsx
import { AgentRuntimeApp } from "@agentruntime-labs/apps-react";
import "@agentruntime-labs/apps-react/styles.css";

export function Menu({ search }: { search: string }) {
    return <AgentRuntimeApp publishableKey="ar_pk_..." appId="app_..." inputs={{ q: search }} />;
}
```

No `<AgentRuntimeProvider>` is needed. (`AgentRuntimeApp` with `app="..."` and a provider is the signed-in host; passing
`publishableKey` selects the visitor host.)

### Props

| Prop | Type | Notes |
| --- | --- | --- |
| `publishableKey` | `string` | Required. `ar_pk_...`. A secret key (`pat_...`) is refused and nothing is sent. |
| `appId` | `string` | Required. |
| `view` | `string` | Screen to show. Without it: the app's default screen, else its first screen (one extra request). |
| `inputs` | `Record<string, string \| number \| boolean>` | Values for the screen's input parameters. When they change, the screen loads again after `inputsDebounceMs` and the old screen stays up meanwhile. Key order doesn't matter. |
| `baseUrl` | `string` | Default `https://api.agentruntime.io`. |
| `inputsDebounceMs` | `number` | Default 300. `0` loads at once. |
| `theme`, `colorScheme`, `className`, `style`, `frame`, `components` | | Same as the signed-in host. |
| `loadingFallback`, `errorFallback(error, retry)` | | Replace the built-in loading and error states. |
| `onError(error)` | | Called with every load error. |

Import `@agentruntime-labs/apps-react/styles.css` once. Styles are scoped under `.ar-app` and don't touch your page.

### Without React

```ts
import { createEmbedTransport } from "@agentruntime-labs/apps-js";

const embed = createEmbedTransport({ publishableKey: "ar_pk_..." });
const app = await embed.getApp!({ appId: "app_..." }); // { name, defaultViewId, navigation: [{ view_id, label }] }
const screen = await embed.render({ appId: "app_...", viewId: app.defaultViewId!, inputs: { q: "tea" } });
// screen.tree is the read-only screen; screen.interaction.mode === "read_only"
```

## Requests it makes

| Call | Request |
| --- | --- |
| `getApp(appId)` | `GET /v1/embed/apps/{appId}` |
| `render({ appId, viewId, inputs })` | `POST /v1/embed/render` with `{ "app_id", "view_id", "inputs" }` |

Every request carries `X-AgentRuntime-Key: ar_pk_...`, uses `credentials: "omit"` (no cookies) and has no
`Authorization` header. The browser adds `Origin`.

## Errors

Failures are `EmbedError` (from `@agentruntime-labs/apps-js`) with a `code`:

| `code` | HTTP | Meaning | What the built-in state says |
| --- | --- | --- | --- |
| `invalid_key` | 401 | Missing, malformed, unknown or revoked key, or embedding is off for the app. | It's turned off, or its access key isn't valid. |
| `origin_not_allowed` | 403 | The page's site isn't in the app's allowed sites. | This site isn't allowed to show this app. |
| `not_found` | 404 | No such app or screen, or the screen isn't open to visitors. | App not found. |
| `rate_limited` | 429 | Over a limit. `retryAfterSeconds` is set when the server said how long. | Too many requests; try again in N seconds. |
| `unavailable` | 5xx | The service can't answer right now. | Temporarily unavailable. |
| `bad_input` | 400 | An input value was refused; `message` names the input. | Those values can't be used. |
| `not_available` | - | Client side: an action was attempted. | (never shown) |
| `unknown` | other | Anything else. | Unable to load this app. |

Network failures (offline, DNS, timeout) stay `NetworkError`.

**In a browser, refusals look like network failures.** The API adds CORS headers only after the key is known and
the page's site is allowed, so a browser can't read a 401 `invalid_key` (unknown or revoked key, embedding off) or a
403 `origin_not_allowed`: the request fails as if offline, and the browser console shows it as blocked by CORS. The
SDK then gives a `NetworkError` (`code: "network_error"`) whose message lists these causes, and the built-in state
says: "This app can't be shown right now. It may be turned off, or this site may not be allowed to show it. If
you're offline, check your connection." A timeout (`code: "timeout"`) says the app is taking too long to load. The
`invalid_key` and `origin_not_allowed` codes reach code that runs outside a browser, such as a server.

**Retries.** Reads retry on 502, 503, 504 and on 429 when `Retry-After` is 5 seconds or less (up to two retries,
waiting what the server asked). A longer `Retry-After` fails at once so the page can show the hint. 400, 401, 403 and
404 are never retried.

If a refresh fails after a screen has loaded (for example a 429 while typing), the old screen stays and a small notice
with "Try again" appears above it.

## Allowed sites and CORS

The app's owner chooses which sites may show it (Console, the app's Embed settings). The API answers a request only
when its `Origin` is on that list, and then sends the CORS headers for that origin; otherwise it answers 403 with no
CORS headers, which a browser reports as a blocked request as well as the 403. Add your site's exact origin
(scheme, host and port, e.g. `https://example.com` or `http://localhost:5199` while developing). A publishable key
copied to another site doesn't work there.

## Try it

`examples/demo/embed.html` (`pnpm demo`, then open the "Embed (visitors)" page). Put your key in
`examples/demo/.env.local` as `VITE_AR_EMBED_KEY` and the app id as `VITE_AR_EMBED_APP_ID`; see
`examples/demo/.env.example` (placeholder values only).

## Licence

Apache-2.0 (see `LICENSE`).
