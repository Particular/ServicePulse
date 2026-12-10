# Toasts

This page covers how to raise a toast and how to open a modal dialog. The two are connected. A toast that appears while a modal dialog is open, such as a "Could not connect to ServiceControl" error while the Get Started dialog is open, must render inside that dialog. Otherwise the user sees the toast on top of the dialog but cannot click it, close it, or reach it with a screen reader. [Toasts and modal dialogs](#toasts-and-modal-dialogs) explains why. [Design](../DESIGN.md#toast) holds the visual rules and timeouts.

## Raising a toast

Call `toast.success`, `toast.info`, `toast.warning` or `toast.error` from `@/composables/toast` for a plain-text message. Stores and composables can call it too, outside components. The options are `title` and `persistent`.

Use `<ToastNotification v-model:open>` with `type`, `title` and `persistent` for a toast with links or buttons. Its default slot is the content, so the content is written in the template like any other Vue markup, and never as an HTML string. Put actions in its `actions` slot, which renders them on a row below the content, and use `ToastAction` for each one: `to` for a route, `href` for a URL, `@click` for anything else, such as a retry, and `primary` for the main action. A toast that asks the user to act should be `persistent`; no toast sets its own timeout.

```vue
<script setup lang="ts">
import { ref } from "vue";
import { toast } from "@/composables/toast";
import ToastNotification from "@/components/toast/ToastNotification.vue";
import ToastAction from "@/components/toast/ToastAction.vue";

const saveFailed = ref(false);

async function save() {
  saveFailed.value = false;
  try {
    await saveRedirect();
    toast.success("Redirect saved");
  } catch {
    saveFailed.value = true;
  }
}
</script>

<template>
  <ToastNotification v-model:open="saveFailed" type="error" persistent>
    The redirect could not be saved.
    <template #actions>
      <ToastAction primary @click="save">Retry</ToastAction>
    </template>
  </ToastNotification>
</template>
```

`ToastStore` holds the toasts and their timers. `ToastContainer` is rendered once in `AuthApp.vue` and draws them, so toasts also show on the loading and sign-in screens and stay when the user signs in again. Slot content renders inside `ToastContainer`, so it can use what the app provides, such as the router, but not what a view provides to its own children.

## Opening a modal dialog

Use `ModalDialog`, or `ConfirmDialog` for a question. For a `<dialog>` of your own, call `showModal` from `useModalDialog`, as `MaximizableCodeEditor.vue` does:

```vue
<script setup lang="ts">
import { ref, useTemplateRef, watch } from "vue";
import { useModalDialog } from "@/composables/modalDialog";

const open = ref(false);
const dialog = useTemplateRef<HTMLDialogElement>("dialog");
const { showModal } = useModalDialog();

watch(dialog, (element) => {
  if (element) showModal(element);
});
</script>

<template>
  <dialog v-if="open" ref="dialog" aria-labelledby="title" @close="open = false">
    <h2 id="title">Title</h2>
    <button type="button" @click="dialog?.close()">Close</button>
  </dialog>
</template>
```

## Toasts and modal dialogs

A dialog opened with `showModal()` makes everything outside it inert, including popovers in the top layer above it. This is the HTML specification's "blocked by a modal dialog" rule, and [whatwg/html#9936](https://github.com/whatwg/html/issues/9936) and [#11195](https://github.com/whatwg/html/issues/11195) discuss changing it. A toast outside the dialog stays visible, but nobody can click it, focus it, or reach it with a screen reader.

Code that opens a modal dialog uses `ModalDialog`, or calls `showModal` from `useModalDialog` instead of the element's own `showModal()`; ESLint rejects the element's own call. The composable registers a toast host until the dialog closes or its component unmounts, and the toasts render in the host registered last. `ModalDialog` registers its element marked `aria-modal`, so screen readers that honor `aria-modal` reach the toasts. Other dialogs register the dialog element.

The toast stack is a `popover="manual"` element, so it renders in the top layer. After each move the container hides and shows it again, which puts it above the dialog. A browser without popover support shows the stack with fixed positioning. Other code must not use the Popover API, because a popover outside the topmost modal dialog cannot be clicked or focused while that dialog is open; ESLint rejects it outside `ToastContainer`. Moving the stack takes focus out of it, and some browsers fire no `focusout` when that happens, so the container releases the focus pause after each move.

Chrome's guidance suggests holding background toasts back while a modal dialog is open. ServicePulse shows them inside the dialog instead, because a toast such as a lost connection matters while a dialog is open.

Each toast is an alert. Moving the stack inserts the toasts again, and some screen readers may read them out again. This has not been tested with a screen reader.
