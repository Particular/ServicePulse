# Toasts

This page covers how the frontend raises toasts and why toasts move into modal dialogs. [Design](../DESIGN.md#toast) holds the visual rules and timeouts.

## Raising a toast

Call `toast.success`, `toast.info`, `toast.warning` or `toast.error` from `@/composables/toast` for a plain-text message. Stores and composables can call it too, outside components. The options are `title` and `persistent`.

Use `<ToastNotification v-model:open>` with `type`, `title` and `persistent` for a toast with links or buttons. Its slot is the content, so the content is markup and never an HTML string. Use `ToastAction` for an action: `to` for a route, `href` for a URL, and `primary` for the main action.

`ToastStore` holds the toasts and their timers. `ToastContainer` is rendered once in `App.vue` and draws them. Slot content renders inside `ToastContainer`, so it can use what the app provides, such as the router, but not what a view provides to its own children.

## Toasts and modal dialogs

A dialog opened with `showModal()` makes everything outside it inert, including popovers in the top layer above it. This is the HTML specification's "blocked by a modal dialog" rule, and [whatwg/html#9936](https://github.com/whatwg/html/issues/9936) and [#11195](https://github.com/whatwg/html/issues/11195) discuss changing it. A toast outside the dialog stays visible, but nobody can click it, focus it, or reach it with a screen reader.

Code that opens a modal dialog calls `showModal` from `useModalDialog` instead of calling the element's `showModal()` itself. The composable registers a toast host until the dialog closes or its component unmounts, and the toasts render in the host registered last. `ModalDialog` registers its element marked `aria-modal`, so screen readers that honor `aria-modal` reach the toasts. Other dialogs register the dialog element.

The toast stack is a `popover="manual"` element, so it renders in the top layer. After each move the container hides and shows it again, which puts it above the dialog. A browser without popover support shows the stack with fixed positioning. Moving the stack takes focus out of it, and some browsers fire no `focusout` when that happens, so the container releases the focus pause after each move.

Chrome's guidance suggests holding background toasts back while a modal dialog is open. ServicePulse shows them inside the dialog instead, because a toast such as a lost connection matters while a dialog is open.

Each toast is an alert. Moving the stack inserts the toasts again, and some screen readers may read them out again. This has not been tested with a screen reader.
