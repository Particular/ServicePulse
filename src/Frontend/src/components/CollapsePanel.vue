<script setup lang="ts">
defineProps<{ open: boolean }>();
</script>

<template>
  <div class="collapse-panel" :class="{ closed: !open }">
    <div class="collapse-panel-content">
      <slot />
    </div>
  </div>
</template>

<style scoped>
.collapse-panel {
  display: grid;
  grid-template-rows: 1fr;
  opacity: 1;
}

.collapse-panel.closed {
  display: none;
  grid-template-rows: 0fr;
  opacity: 0;
}

/* The 4px of padding cancelled by the margin keeps focus outlines inside the clipped area. */
.collapse-panel-content {
  min-height: 0;
  overflow: hidden;
  padding: 4px;
  margin: -4px;
}

@media (prefers-reduced-motion: no-preference) {
  .collapse-panel {
    transition:
      grid-template-rows var(--sp-motion-duration) var(--sp-motion-ease),
      opacity var(--sp-motion-duration) var(--sp-motion-ease),
      display var(--sp-motion-duration) allow-discrete;
  }

  @starting-style {
    .collapse-panel {
      grid-template-rows: 0fr;
      opacity: 0;
    }
  }
}
</style>
