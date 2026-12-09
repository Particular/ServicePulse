<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from "vue-router";

defineProps<{ to?: RouteLocationRaw; href?: string; primary?: boolean }>();
</script>

<template>
  <RouterLink v-if="to" :to="to" class="btn btn-sm toast-action" :class="{ 'toast-action-primary': primary }"><slot /></RouterLink>
  <a v-else-if="href" :href="href" class="btn btn-sm toast-action" :class="{ 'toast-action-primary': primary }"><slot /></a>
  <button v-else type="button" class="btn btn-sm toast-action" :class="{ 'toast-action-primary': primary }"><slot /></button>
</template>

<style scoped>
.toast-action {
  --bs-btn-color: var(--bs-body-color);
  --bs-btn-bg: transparent;
  --bs-btn-border-color: rgb(0 0 0 / 20%);
  --bs-btn-hover-color: var(--bs-body-color);
  --bs-btn-hover-bg: rgb(0 0 0 / 5%);
  --bs-btn-hover-border-color: rgb(0 0 0 / 25%);
  --bs-btn-active-color: var(--bs-body-color);
  --bs-btn-active-bg: rgb(0 0 0 / 10%);
  --bs-btn-active-border-color: rgb(0 0 0 / 25%);
  margin-block-start: 10px;
  margin-inline-end: 8px;
}

.toast-action-primary {
  --bs-btn-color: #fff;
  --bs-btn-bg: var(--toast-accent);
  --bs-btn-border-color: var(--toast-accent);
  --bs-btn-hover-color: #fff;
  --bs-btn-hover-bg: color-mix(in srgb, var(--toast-accent) 85%, black);
  --bs-btn-hover-border-color: color-mix(in srgb, var(--toast-accent) 85%, black);
  --bs-btn-active-color: #fff;
  --bs-btn-active-bg: color-mix(in srgb, var(--toast-accent) 75%, black);
  --bs-btn-active-border-color: color-mix(in srgb, var(--toast-accent) 75%, black);
}
</style>
