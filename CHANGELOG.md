# Changelog

## 0.1.2 (2026-12-06)

- Embed: when a browser gets no readable answer, the built-in state no longer says "Couldn't reach AgentRuntime.
  Check your connection". A refused key or site arrives without CORS headers, so the browser reports a failed
  request; the state now says the app may be turned off or the site may not be allowed, or the visitor may be
  offline. The `NetworkError` message lists the causes for developers. A timeout says the app is taking too long.
- Embed: the `invalid_key` state says "It's turned off, or its access key isn't valid." (the API also answers
  `invalid_key` when embedding is off).

## 0.1.1 (2026-12-06)

- First release published from GitHub Actions with npm trusted publishing (no token) and provenance.
- No code changes.

## 0.1.0 (2026-12-06)

- First public release of `@agentruntime-labs/apps-js` and `@agentruntime-labs/apps-react`.
- Embed transport: show an AgentRuntime App on your website to visitors who are not signed in, with a publishable
  key that works only from the sites you list. Read-only.
- `<AgentRuntimeApp publishableKey appId view inputs />` renders the shared version of a screen, including images,
  galleries and file previews from file columns.
