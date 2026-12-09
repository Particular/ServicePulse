<script setup lang="ts">
import { RouterLink } from "vue-router";
import { computed } from "vue";
import { storeToRefs } from "pinia";
import { faDatabase } from "@fortawesome/free-solid-svg-icons";
import FAIcon from "@/components/FAIcon.vue";
import ExclamationMark from "@/components/ExclamationMark.vue";
import routeLinks from "@/router/routeLinks";
import { WarningLevel } from "@/components/WarningLevel";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";

const { severity, phaseKind } = storeToRefs(useDataMigrationStore());
const failedState = "Attention needed. A background category is Failed.";

const warningLevel = computed(() => {
  switch (severity.value) {
    case "warning":
      return WarningLevel.Warning;
    case "info":
      return WarningLevel.Info;
    default:
      return WarningLevel.None;
  }
});

const state = computed(() => {
  switch (phaseKind.value) {
    case "copierStopped":
      return "Attention needed. The background copy stopped on an error.";
    case "failedWhileCopying":
    case "failed":
      return failedState;
    case "notStarted":
      return "Waiting to start.";
    case "waiting":
      return "Waiting to copy.";
    case "copying":
      return "Copying in the background.";
    case "paused":
      return "Paused.";
    case "cancelling":
      return "Being cancelled.";
    case "finished":
      return "Finished. Check the result and mark the migration complete.";
    default:
      return "No migration.";
  }
});

const tooltip = computed(() => `Data migration: ${state.value}`);
</script>

<template>
  <RouterLink aria-describedby="data-migration-menu-state" :to="routeLinks.dataMigration">
    <FAIcon :icon="faDatabase" />
    <span class="side-bar-label">Data migration</span>
    <span title="" class="tooltip-target" v-tippy="tooltip">
      <ExclamationMark :type="warningLevel" v-if="warningLevel !== WarningLevel.None" />
    </span>
    <span id="data-migration-menu-state" hidden>{{ state }}</span>
  </RouterLink>
</template>

<style scoped>
.tooltip-target {
  display: inline-flex;
}
</style>
