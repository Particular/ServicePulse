<script setup lang="ts">
import { onErrorCaptured, provide, ref, watch } from "vue";
import NoData from "@/components/NoData.vue";
import logger from "@/logger";
import { extensionFolderKey } from "./backend";
import type { Extension } from "./types";

const props = defineProps<{ extension: Extension; folder: string }>();

// A getter, because the router reuses this view when navigating between extensions.
provide(extensionFolderKey, () => props.folder);

const failed = ref(false);

watch(
  () => props.extension.id,
  () => (failed.value = false)
);

onErrorCaptured((error) => {
  logger.error(`Extension ${props.extension.id} failed`, error);
  failed.value = true;
  return false;
});
</script>

<template>
  <div class="container">
    <NoData v-if="failed" :message="`${extension.title} could not be displayed`" />
    <component :is="extension.component" v-else :key="extension.id" />
  </div>
</template>
