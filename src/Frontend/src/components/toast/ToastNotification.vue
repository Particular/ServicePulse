<script setup lang="ts">
import { onBeforeUnmount, watch, type VNode } from "vue";
import { useToastStore, type ToastType } from "@/stores/ToastStore";

const open = defineModel<boolean>("open", { required: true });
const props = defineProps<{
  type: ToastType;
  title?: string;
  persistent?: boolean;
}>();
const slots = defineSlots<{ default?: () => VNode[]; actions?: () => VNode[] }>();
const store = useToastStore();

let id: number | undefined;

function close() {
  if (id === undefined) return;
  const closing = id;
  id = undefined;
  store.close(closing);
}

watch(
  open,
  (isOpen) => {
    if (!isOpen) {
      close();
    } else if (id === undefined) {
      id = store.show({
        type: props.type,
        title: props.title,
        persistent: props.persistent,
        content: () => slots.default?.(),
        actions: () => slots.actions?.(),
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
    if (id !== undefined) store.update(id, { type, title });
  }
);

onBeforeUnmount(close);
</script>

<template>
  <template></template>
</template>
