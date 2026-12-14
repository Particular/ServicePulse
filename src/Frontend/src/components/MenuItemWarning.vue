<script setup lang="ts">
import { computed } from "vue";
import ExclamationMark from "@/components/ExclamationMark.vue";
import { WarningLevel } from "@/components/WarningLevel";

const props = defineProps<{
  descriptionId: string;
  level: WarningLevel;
  label: string;
  state: string;
}>();

const tooltip = computed(() => `${props.label}: ${props.state}`);
</script>

<template>
  <span title="" class="tooltip-target" v-tippy="tooltip">
    <ExclamationMark :type="level" v-if="level !== WarningLevel.None" />
  </span>
  <span :id="descriptionId" hidden>{{ state }}</span>
</template>

<style scoped>
.tooltip-target {
  display: inline-flex;
}
</style>
