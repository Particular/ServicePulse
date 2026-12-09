<script setup lang="ts">
import { RouterLink } from "vue-router";
import { computed, useId } from "vue";
import { storeToRefs } from "pinia";
import { faDatabase } from "@fortawesome/free-solid-svg-icons";
import FAIcon from "@/components/FAIcon.vue";
import MenuItemWarning from "@/components/MenuItemWarning.vue";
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

const stateId = useId();
</script>

<template>
  <RouterLink :aria-describedby="stateId" :to="routeLinks.dataMigration">
    <FAIcon :icon="faDatabase" />
    <span class="side-bar-label">Data migration</span>
    <MenuItemWarning :description-id="stateId" :level="warningLevel" label="Data migration" :state="state" />
  </RouterLink>
</template>
