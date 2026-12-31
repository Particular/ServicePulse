# ServicePulse extension SDK

Build a ServicePulse extension: a menu item and a page that look like the rest of ServicePulse. This is a prototype and the API can change.

## Start

1. Copy `template/` to a new folder.
2. Run `npm install path/to/servicepulse-extension-sdk-0.1.0.tgz`.
3. Change the id in `vite.config.js` and `src/index.ts`, and the title and icon in `src/index.ts`.
4. Run `npm run build`.
5. Copy `dist/<id>/` into the ServicePulse extensions folder.
6. Reload ServicePulse.

## What you can use

Import from `servicepulse-extension-sdk/kit`:

| Name                           | Purpose                                                                  |
| ------------------------------ | ------------------------------------------------------------------------ |
| `ActionButton`                 | Buttons                                                                  |
| `ModalDialog`, `ConfirmDialog` | Dialogs                                                                  |
| `DataView`, `PaginationStrip`  | Paged lists                                                              |
| `ColumnHeader`                 | Sortable column headers                                                  |
| `FilterInput`                  | Text filter                                                              |
| `TextInput`                    | Single-line text field                                                   |
| `NoData`, `LoadingSpinner`     | Empty and loading states                                                 |
| `FAIcon`                       | Font Awesome icons                                                       |
| `toast`                        | Notifications                                                            |
| `fetchFromServiceControl`      | `GET` request to ServiceControl with the signed-in user's token          |
| `useBackend`                   | Requests to your extension's own backend with the signed-in user's token |

ServicePulse provides Vue and Vue Router, so import from `vue` and `vue-router` as usual. `useRoute().params.subPath` holds the part of the address after your extension's page. Do not use an API that is newer than the versions in your ServicePulse. Other packages, such as icons, are bundled into your extension.

The `row` and `col-*` classes lay out pages the way ServicePulse does.

## Your own backend

The administrator puts a `config.json` next to `index.js`:

```json
{ "backendUrl": "https://reports.example.com/api/" }
```

In a component's setup, call `useBackend()`. Its `fetch(path, init)` takes a path relative to that address and any method. `isConfigured()` tells whether there is an address.

ServicePulse sends the token that ServiceControl accepts. Your backend must:

- Validate it, with the authority and audience that ServiceControl uses.
- Decide what the user may do. ServiceControl's permissions do not cover your backend.
- Allow the address of ServicePulse with CORS, unless a reverse proxy serves both from one address.

`template/backend/` is a sample in ASP.NET Core. Run it with `dotnet run`, after setting:

| Setting (environment variable) | Value                                                                     |
| ------------------------------ | ------------------------------------------------------------------------- |
| `Authentication__Authority`    | ServiceControl's authority                                                |
| `Authentication__Audience`     | ServiceControl's audience                                                 |
| `Authentication__WriteRole`    | Optional role, read from the `roles` claim, that is needed to save a note |
| `AllowedOrigins__0`            | The address of ServicePulse                                               |

If ServiceControl runs without authentication, set `Authentication__Enabled=false`.

## Limits

- A backend receives a token that ServiceControl accepts, so it can act as the signed-in user. Point `config.json` only at backends you trust.
- An extension has the same access as the signed-in user. Its files are downloadable without signing in, so do not put secrets in them.
- ServicePulse skips an extension built for another API version.
- `fetchFromServiceControl` only reads.
