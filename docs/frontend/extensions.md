# Extensions

An extension adds a menu item and a page to ServicePulse. It is built and installed separately from ServicePulse. This is a first prototype: only the frontend part exists, and no host has support for installing extensions.

## Loading

`src/extensions/loader.ts` reads `extensions.json` next to `index.html` before the app mounts:

```json
{ "extensions": [{ "script": "extensions/sample/index.js", "style": "extensions/sample/index.css" }] }
```

Each script is an ES module whose default export is an `Extension` (`src/extensions/types.ts`). The page is at `#/ext/<id>` and the menu item is above Configuration. ServicePulse skips an extension that does not load within 5 seconds, targets another API version, or is served from another origin. A missing manifest means no extensions.

## What an extension shares with ServicePulse

An extension renders inside the ServicePulse Vue app. It does not bundle Vue. Its build replaces imports of `vue` and `@servicepulse/kit` with the objects ServicePulse puts on `window.ServicePulse` (`sample-extension/host-modules.mjs`).

`src/extensions/kit.ts` and the Vue version are public API. Increase `EXTENSION_API_VERSION` for a breaking change.

An extension runs with the same access as ServicePulse, including the signed-in user's token. Install only extensions you trust.

## Try the sample

From `src/Frontend`:

1. Run `npm run build:sample-extension`.
2. Run `VITE_MOCK_SCENARIO=extensions npm run dev:mocks`.

The build writes to `public/`, which Git ignores. A later `npm run build` of ServicePulse on the same machine copies the sample into `dist/`.
