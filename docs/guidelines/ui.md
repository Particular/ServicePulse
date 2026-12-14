# UI changes

## Applies to

- Paths: `src/Frontend/**`
- Changes: anything users see or interact with in ServicePulse, such as views, components, styles, navigation, and UI copy.
- The guideline applies to a change that matches both, so a change to test code or mock data alone is not a UI change.
- The rules for bigger changes apply to a change of the visual direction or of the navigation or page structure, and to a change that spans several areas; they do not apply to fixes, copy changes, or changes to a single component.

## Rules

- A UI change must be consistent with `docs/PRODUCT.md` and with `docs/DESIGN.md` once it exists.
- When `docs/DESIGN.md` and existing code disagree, a change must follow `docs/DESIGN.md` and name the difference in the pull request.
- `PRODUCT.md` and `DESIGN.md` must exist only under `docs/`.
- A principle that should outlive a change should be recorded in `docs/DESIGN.md` for visual and interaction rules, or in `docs/PRODUCT.md` for product facts.
- A bigger change must list its assumptions and its constraints separately and have both confirmed by the person who asked for it before design work starts.
- A bigger change should state what the code or data already shows as facts, which need no confirmation, rather than as assumptions.
- A bigger change must list only the assumptions that would change one of its decisions if they were wrong.
- Each assumption must be a claim about users or their context that could be wrong, with its source (`docs/PRODUCT.md`, data, or "assumed") and the evidence that would show it is wrong.
- The constraints of a bigger change must cover what it has to respect regardless of the assumptions, such as requirements from `docs/PRODUCT.md`, accessibility, existing behavior, scope, and stakeholder decisions.
- A bigger change should state the preservation of existing behavior as one constraint and list the behaviors it covers as review criteria, which need no separate confirmation.
- Each design decision in a bigger change must name the assumption or constraint it rests on.
- A bigger change must leave a `docs/` page current on how the navigation or page structure works: update the page that covers it, or add one and list it in `docs/README.md`. The page describes the current design, not the change; the pull request carries the change.
- The pull request of a bigger change must list its assumptions, constraints, and decisions, mark each as new, existing, or changed, and state which assumptions turned out wrong or partly wrong.
- A UI change must be checked in the running UI with mock data on every existing view it can affect, at a width on each side of every layout breakpoint it can affect, and compared with the same views before the change; a change to the shell or to shared styles affects every view.
- The pull request of every UI change, including a change to behavior only, must state that the layout check was done or why the change cannot affect a view's layout, and must list a view and width only for a layout difference it found, with whether the difference was fixed or accepted by the person who asked for the change.
- Until Bootstrap is removed, views must use the shared components in `src/Frontend/src/components`, such as `ActionButton`, `ModalDialog`, `ConfirmDialog`, and `DropDown`, and extend them when needed.
- Until Bootstrap is removed, a shared component should use Bootstrap's built-in component when one exists, rather than drawing its own with custom CSS.
- Content that covers the whole page must open as a native modal `<dialog>` through `ModalDialog` or through `showModal` from `@/composables/modalDialog`, not as an element positioned above the page.
- UI code must raise a text toast with `toast.success`, `toast.info`, `toast.warning`, or `toast.error` from `@/composables/toast`, and a toast with actions with `ToastNotification`, with each action a `ToastAction` in its `actions` slot; a change must not add another toast library or toast container.
- A toast must not set its own timeout, and a toast that asks the user to act should be `persistent`.
- A component must lay itself out correctly inside any parent, and a layout problem must be fixed in the component that has it, not with options or styles on its parents.
- Views must not add Bootstrap component classes, such as `btn`, `modal`, `dropdown`, `alert`, and `badge`, or `data-bs-*` attributes.
- New code should use Bootstrap grid and utility classes only for layout, until replacements exist.
- `docs/DESIGN.md` must name components by role, never by a Bootstrap class, and must record what Bootstrap theming cannot yet deliver as a known gap.

## Rationale

[#3189](https://github.com/Particular/ServicePulse/pull/3189) introduced these rules. Written assumptions let reviewers check a bigger change against them rather than against taste, and shared components keep the Bootstrap removal inside those components. A short list of facts, decision-bearing assumptions, and constraints is one a person can confirm before design work starts. Views size themselves with viewport media queries, so a change outside a view can break its layout without failing a test, and layouts break first at the edges of a breakpoint. The rules on Bootstrap's built-in components and on components that lay themselves out come from the review of [#3194](https://github.com/Particular/ServicePulse/pull/3194) and [#3195](https://github.com/Particular/ServicePulse/pull/3195): a custom switch broke inside a wrapper, and a fix in the wrapper would have had to be repeated by every parent. The modal dialog and toast rules come from [#3229](https://github.com/Particular/ServicePulse/pull/3229): a modal dialog makes everything outside it inert, so toasts must render inside the topmost one, and only `useModalDialog` tells them where it is. [Toasts](../frontend/toasts.md) explains how. ESLint rejects calling a dialog's own `showModal()`, the Popover API outside the toast container, and `v-html`.

## Skill

`servicepulse-ui`
