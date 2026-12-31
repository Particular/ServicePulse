# Engineering context

## About this repository

ServicePulse is the web operations console of the Particular Service Platform. It shows data from ServiceControl and ServiceControl Monitoring instances and lets users act on it, mainly on failed messages. For local build and test steps see the [README.md](../README.md).

- `src/Frontend/` — the Vue application that users see
- `src/ServicePulse/` — the ASP.NET Core host, also used by the container image
- `src/ServicePulse.Host/` — the .NET Framework host for Windows installations
- `src/Particular.ServicePulse.Core/`, `src/Particular.PlatformSample.ServicePulse/` — ServicePulse binaries packaged for integrated ServicePulse and for Particular.PlatformSample
- `src/Setup/`, `src/ServicePulse.Install.CustomActions/` — the Windows installer
- `src/SmokeTest.*/` — endpoints for manual smoke testing against ServiceControl
- `.github/workflows/` — CI pipelines

## Start here

- [ServicePulse documentation](https://docs.particular.net/servicepulse/) — public documentation entry point
- [README.md](../README.md) — how to build, run, and test locally
- [Contributing](https://docs.particular.net/platform/contributing) — contribution process
- [Hosting options](hosting-options.md) — the ways ServicePulse can be hosted
- [Frontend testing and mocking basics](frontend/testing-basics.md) — mock scenarios and focused Vitest runs

## Architecture and design

- [Product](PRODUCT.md) — who ServicePulse is for, the situations it is used in, and what it must do
- [Design](DESIGN.md) — the visual rules and tokens that UI changes follow
- [Platform topology](platform-topology.md) — how ServicePulse models ServiceControl instances and which ones it calls directly
- [Platform health page](frontend/platform-health-page.md) — how Platform health derives its rows and severity
- [Data migration page](frontend/data-migration-page.md): how the Data migration page, the Dashboard banner and the nav item derive availability, severity and polling, and how an administrator starts, pauses, resumes, retries and abandons each category, changes a copy date and marks the finished migration complete
- [Custom checks page](frontend/custom-checks-page.md) — how internal platform custom checks relate to other views
- [Extensions](frontend/extensions.md): how separately built extensions add a menu item and a page
- [Toasts](frontend/toasts.md) — how to raise a toast or notification, and how to open a modal dialog with `useModalDialog` so toasts stay usable over it
- [Navigation shell](frontend/navigation-shell.md) — how the side bar and footer behave at each width, why views keep a 930px content width, and how dialogs and overlays stack above the shell

## Guidelines

- [UI changes](guidelines/ui.md) — every change under `src/Frontend/**` that users can see or interact with: check the layout with mock data and state the check in the pull request, use the shared components instead of adding Bootstrap component classes, open modal dialogs only through `ModalDialog` or `useModalDialog`, raise toasts only through `@/composables/toast` or `ToastNotification`, fix layout problems in the component that has them, and for a change to the navigation, the page structure, or the visual direction, list assumptions and constraints for confirmation before design work starts. Skill: `servicepulse-ui`.
- [Frontend stores](guidelines/frontend-stores.md): a change under `src/Frontend/src/stores/**` that adds a store or changes its ServiceControl requests or user feedback: send requests through a client for the area, and return a result so the calling component shows the toast; and code that reads a Pinia store: read state and getters through `storeToRefs`.

## Decisions and rationale

- [Architecture and design decisions](decisions/)

### Decisions recorded in pull requests

A pull request is listed here only when it is the canonical record for a decision area: it establishes a durable constraint or convention, or rejects an alternative likely to return, and no `docs/` file or ADR covers it. Bug fixes and routine changes are not listed; recover them from `git log` and `gh pr view`.

Keep this index current when a canonical source is added, replaced, or retired; link, do not copy.
