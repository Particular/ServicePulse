<script setup lang="ts">
import { RouterLink } from "vue-router";
import FAIcon from "@/components/FAIcon.vue";
import { extensionPath } from "./registry";
import type { Extension } from "./types";

defineProps<{ extension: Extension }>();
</script>

<template>
  <RouterLink :to="extensionPath(extension.id)">
    <FAIcon :icon="extension.icon" />
    <span class="side-bar-label">{{ extension.title }}</span>
  </RouterLink>
</template>
