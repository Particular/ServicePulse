<script setup lang="ts">
import { onMounted, useId, useTemplateRef } from "vue";
import ActionButton from "@/components/ActionButton.vue";

withDefaults(
  defineProps<{
    heading: string;
    confirmLabel: string;
    cancelLabel: string;
    headingLevel?: 2 | 3 | 4;
    loading?: boolean;
    tone?: "danger" | "neutral";
  }>(),
  { headingLevel: 3, loading: false, tone: "danger" }
);

const emit = defineEmits<{ confirm: []; cancel: [] }>();

const headingId = useId();
const headingElement = useTemplateRef<HTMLElement>("headingElement");
const panel = useTemplateRef<HTMLElement>("panel");

defineExpose({ hasFocus: () => panel.value?.contains(document.activeElement) ?? false });

onMounted(() => {
  headingElement.value?.focus();
  const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  panel.value?.scrollIntoView({ block: "nearest", behavior: reducedMotion ? "auto" : "smooth" });
});
</script>

<template>
  <div ref="panel" class="inline-confirm" :class="{ neutral: tone === 'neutral' }" role="group" :aria-labelledby="headingId" @keydown.esc.stop="!loading && emit('cancel')">
    <component :is="`h${headingLevel}`" :id="headingId" ref="headingElement" class="inline-confirm-heading" tabindex="-1">{{ heading }}</component>
    <div class="inline-confirm-body">
      <slot />
    </div>
    <div class="inline-confirm-actions">
      <ActionButton :variant="tone === 'neutral' ? 'primary' : 'danger'" :loading="loading" @click="emit('confirm')">{{ confirmLabel }}</ActionButton>
      <ActionButton :disabled="loading" @click="emit('cancel')">{{ cancelLabel }}</ActionButton>
    </div>
  </div>
</template>

<style scoped>
.inline-confirm {
  display: grid;
  gap: 0.5rem;
  padding: 0.875rem 1rem;
  border: 1px solid #f1c6c4;
  border-left: 4px solid var(--bs-danger);
  border-radius: 6px;
  background: #fdf3f2;
  scroll-margin-block: 0.5rem;
}

.inline-confirm.neutral {
  border-color: #cfe0e2;
  border-left-color: var(--sp-blue);
  background: #f6f9f9;
}

.inline-confirm-heading {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: #243435;
}

.inline-confirm-heading:focus-visible {
  outline: 2px solid var(--sp-blue);
  outline-offset: 2px;
}

.inline-confirm-body {
  display: grid;
  gap: 0.375rem;
  color: #354243;
}

.inline-confirm-body :deep(p) {
  margin: 0;
}

.inline-confirm-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-top: 0.25rem;
}

@media (prefers-reduced-motion: no-preference) {
  .inline-confirm {
    animation: inline-confirm-in var(--sp-motion-duration) var(--sp-motion-ease);
  }
}

@keyframes inline-confirm-in {
  from {
    opacity: 0;
    transform: translateY(-4px);
  }
}
</style>
