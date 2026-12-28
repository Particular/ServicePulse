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

| Name | Purpose |
|---|---|
| `ActionButton` | Buttons |
| `ModalDialog`, `ConfirmDialog` | Dialogs |
| `DataView`, `PaginationStrip` | Paged lists |
| `ColumnHeader` | Sortable column headers |
| `FilterInput` | Text filter |
| `NoData`, `LoadingSpinner` | Empty and loading states |
| `FAIcon` | Font Awesome icons |
| `toast` | Notifications |
| `fetchFromServiceControl` | `GET` request to ServiceControl with the signed-in user's token |

Vue is provided by ServicePulse, so import from `vue` as usual. Do not use a Vue API that is newer than the Vue version in your ServicePulse. Other packages, such as icons, are bundled into your extension.

The `row` and `col-*` classes lay out pages the way ServicePulse does.

## Limits

- An extension has the same access as the signed-in user. Its files are downloadable without signing in, so do not put secrets in them.
- ServicePulse skips an extension built for another API version.
- `fetchFromServiceControl` only reads.
