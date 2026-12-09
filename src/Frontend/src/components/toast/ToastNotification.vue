<script setup lang="ts">
import { onUnmounted, watch, type VNode } from "vue";
import { closeToast, showToast, updateToast, type ToastType } from "./toastQueue";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  type: ToastType;
  title?: string;
  persistent?: boolean;
}>();
const slots = defineSlots<{ default?: () => VNode[] }>();

let id: number | undefined;

function close() {
  if (id === undefined) return;
  const closing = id;
  id = undefined;
  closeToast(closing);
}

watch(
  open,
  (isOpen) => {
    if (!isOpen) {
      close();
    } else if (id === undefined) {
      id = showToast({
        type: props.type,
        title: props.title,
        persistent: props.persistent,
        content: () => slots.default?.(),
        onClose: () => {
          id = undefined;
          open.value = false;
        },
      });
    }
  },
  { immediate: true }
);

watch(
  () => [props.type, props.title] as const,
  ([type, title]) => {
    if (id !== undefined) updateToast(id, { type, title });
  }
);

onUnmounted(close);
</script>

<template>
  <template></template>
</template>
