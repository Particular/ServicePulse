<script setup lang="ts">
import { computed } from "vue";

const props = withDefaults(
  defineProps<{
    value: number;
    max?: number;
    label: string;
    valueText?: string;
  }>(),
  { max: 100, valueText: undefined }
);

const max = computed(() => (Number.isFinite(props.max) && props.max > 0 ? props.max : 100));
const value = computed(() => (Number.isFinite(props.value) ? Math.min(max.value, Math.max(0, props.value)) : 0));
const percent = computed(() => (value.value / max.value) * 100);
const valueText = computed(() => props.valueText ?? `${Math.floor(percent.value)}%`);
</script>

<template>
  <div class="progress" role="progressbar" :aria-label="label" aria-valuemin="0" :aria-valuemax="max" :aria-valuenow="value" :aria-valuetext="valueText">
    <div class="progress-bar" :style="{ width: `${percent}%` }"></div>
  </div>
</template>

<style scoped>
.progress {
  --bs-progress-height: 8px;
  --bs-progress-border-radius: 999px;
  --bs-progress-bg: #e6ecec;
  --bs-progress-bar-bg: var(--sp-blue);
}

@media (prefers-reduced-motion: no-preference) {
  .progress-bar {
    transition: width 1s var(--sp-motion-ease);
  }
}
</style>
