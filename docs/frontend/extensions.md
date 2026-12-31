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

An extension renders inside the ServicePulse Vue app. It does not bundle Vue or Vue Router. Its build leaves imports of `vue`, `vue-router` and `servicepulse-extension-sdk/kit` as they are, and the browser resolves them with the import map in `index.html`. `vite.config.import-map.ts` builds each shared module in `src/extensions/shared/` as an entry point and writes the map with the hashed file names.

`src/extensions/kit.ts`, the types it exposes, and the Vue and Vue Router versions are public API. Increase `EXTENSION_API_VERSION` for a breaking change.

An extension runs with the same access as ServicePulse, including the signed-in user's token. Install only extensions you trust.

## Extension backends

An extension can have its own backend. It is a separate service; ServiceControl is not changed. As with the Monitoring instance, the browser sends it the token and the backend validates it.

`useBackend()` in the kit (`src/extensions/backend.ts`) reads `backendUrl` from `config.json` in the folder the extension was loaded from, and sends the token only below that address. The person who installs the extension writes the file. The [SDK README](../../src/Frontend/extension-sdk/README.md) describes what the backend must do.

`useBackend()` sends the backend the token that ServiceControl accepts. Use it only for backends that meet these conditions:

- They are hosted alongside ServiceControl and secured about as well.
- They do not log the `Authorization` header or store the token.

The design assumes a limited number of extensions that the operator chooses, with no public marketplace. A backend outside these conditions needs a token with its own audience, which ServicePulse does not provide.

## The SDK

`src/Frontend/extension-sdk` is the package that extension authors install. Its [README](../../src/Frontend/extension-sdk/README.md) is their guide. `build.mjs` generates the types, the kit's export names and the API version from the ServicePulse sources, so build the package from the ServicePulse version that the extension targets:

1. Run `node extension-sdk/build.mjs` from `src/Frontend`.
2. Run `npm pack` from `src/Frontend/extension-sdk`.

The package is not published to a registry.

## Try the sample

From `src/Frontend`:

1. Run `npm run build:sample-extension`.
2. Run `VITE_MOCK_SCENARIO=extensions npm run dev:mocks`.

The first command builds the SDK's starter project against the packed SDK and needs access to the npm registry. It writes to `public/`, which Git ignores. A later `npm run build` of ServicePulse on the same machine copies the sample into `dist/`.
