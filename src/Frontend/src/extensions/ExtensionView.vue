<script setup lang="ts">
import { onErrorCaptured, ref, watch } from "vue";
import NoData from "@/components/NoData.vue";
import logger from "@/logger";
import type { Extension } from "./types";

const props = defineProps<{ extension: Extension }>();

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
