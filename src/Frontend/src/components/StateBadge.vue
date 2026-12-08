<script setup lang="ts">
import FAIcon from "@/components/FAIcon.vue";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import { fadeInTransitionHooks } from "@/composables/fadeInTransition";

export type StateBadgeVariant = "healthy" | "degraded" | "unavailable" | "notStarted" | "copying" | "waiting" | "done" | "failed" | "abandoned" | "paused";

withDefaults(
  defineProps<{
    variant: StateBadgeVariant;
    label: string;
    as?: "span" | "button";
    expanded?: boolean;
    controls?: string;
  }>(),
  { as: "span", controls: undefined }
);

defineEmits<{
  toggle: [];
}>();
</script>

<template>
  <button v-if="as === 'button'" type="button" class="badge rounded-pill state-badge state-badge-button" :class="variant" :aria-expanded="expanded" :aria-controls="controls" @click="$emit('toggle')">
    <Transition name="state-badge-label" v-bind="fadeInTransitionHooks">
      <span :key="label">{{ label }}</span>
    </Transition>
    <FAIcon class="state-badge-chevron" :class="{ expanded }" :icon="faChevronDown" />
  </button>
  <span v-else class="badge rounded-pill state-badge" :class="variant">
    <Transition name="state-badge-label" v-bind="fadeInTransitionHooks">
      <span :key="label">{{ label }}</span>
    </Transition>
  </span>
</template>

<style scoped>
.state-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.375rem;
  min-width: 104px;
  padding: 5px 10px;
  font-size: 12px;
  line-height: inherit;
}

.state-badge-button {
  border: none;
  cursor: pointer;
}

.state-badge-button:hover {
  filter: brightness(0.97);
}

.state-badge-button:focus-visible {
  outline: 2px solid var(--sp-blue);
  outline-offset: 2px;
}

.state-badge-chevron {
  font-size: 10px;
}

.state-badge-chevron.expanded {
  transform: rotate(180deg);
}

.state-badge.healthy,
.state-badge.done {
  background: #e3f6ea;
  color: #1f7a3f;
}

.state-badge.degraded,
.state-badge.failed {
  background: #fff2d9;
  color: #9b6200;
}

.state-badge.unavailable {
  background: #fde5e3;
  color: #b53a31;
}

.state-badge.notStarted {
  background: #fff;
  color: #354243;
  box-shadow: inset 0 0 0 1px #9aa8a9;
}

.state-badge.copying {
  background: #e0f2fe;
  color: #075985;
}

.state-badge.waiting {
  background: #fff;
  color: #075985;
  box-shadow: inset 0 0 0 1px #7dd3fc;
}

.state-badge.paused {
  background: #e8edf5;
  color: #3f4f6b;
}

.state-badge.abandoned {
  background: #eceff0;
  color: #4c5b5c;
}

@media (prefers-reduced-motion: no-preference) {
  .state-badge {
    transition:
      background-color var(--sp-motion-duration) var(--sp-motion-ease),
      color var(--sp-motion-duration) var(--sp-motion-ease),
      box-shadow var(--sp-motion-duration) var(--sp-motion-ease);
  }

  .state-badge-chevron {
    transition: transform var(--sp-motion-duration) var(--sp-motion-ease);
  }

  .state-badge-label-enter-active {
    transition: opacity var(--sp-motion-duration) var(--sp-motion-ease);
  }

  .state-badge-label-enter-from {
    opacity: 0;
  }
}
</style>
