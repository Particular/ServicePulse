# Extensions

An extension adds a menu item and a page to ServicePulse. It is built and installed separately from ServicePulse. This is a prototype: extensions can be installed in the container and in integrated ServicePulse, not in the Windows service.

## Installing

Copy a folder that holds `index.js`, and optionally `index.css`, into the extensions folder, then reload the browser.

| Host | Default extensions folder |
|---|---|
| Container | `/app/extensions` |
| Integrated in ServiceControl | `extensions` next to the ServiceControl binaries |

`SERVICEPULSE_EXTENSIONS_PATH` overrides the folder. The folder must exist when the host starts. `Particular.ServicePulse.Core` serves it and generates `extensions.json` from its subfolders, so both hosts behave the same. Integrated ServicePulse needs a ServiceControl build that references a `Particular.ServicePulse.Core` version with this support.

For static hosting, such as IIS, copy the folders to `extensions/` next to `index.html` and write `extensions.json` by hand.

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
