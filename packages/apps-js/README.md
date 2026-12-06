# @agentruntime-labs/apps-js

The framework-free client for embedding [AgentRuntime](https://agentruntime.io) Apps: typed requests, retries and
errors behind a swappable transport. For React, use [`@agentruntime-labs/apps-react`](https://www.npmjs.com/package/@agentruntime-labs/apps-react),
which includes this package.

```bash
npm install @agentruntime-labs/apps-js
```

## Show an App to signed-out visitors (read-only)

```ts
import { createEmbedTransport, EmbedError } from "@agentruntime-labs/apps-js";

const embed = createEmbedTransport({ publishableKey: "ar_pk_..." }); // safe in a web page

try {
    const app = await embed.getApp!({ appId: "app_..." }); // { name, defaultViewId, navigation }
    const screen = await embed.render({ appId: "app_...", viewId: app.defaultViewId!, inputs: { q: "tea" } });
    // screen.tree is the read-only screen
} catch (err) {
    if (err instanceof EmbedError) console.log(err.code, err.retryAfterSeconds);
}
```

Requests go to `https://api.agentruntime.io` (`baseUrl` to change). The key goes in `X-AgentRuntime-Key`; no cookies, no
`Authorization` header. Actions are not available to visitors. The site that shows the App must be on the App's
allowed-sites list.

`EmbedError.code` is one of `invalid_key`, `origin_not_allowed`, `not_found`, `rate_limited` (with `retryAfterSeconds`),
`unavailable`, `bad_input`, `not_available`, `unknown`.

The package also has a Console API transport for signed-in use (`createClient`) and an in-memory mock for tests.

Docs: https://docs.agentruntime.io/platform/embed-apps

Licence: Apache-2.0.
