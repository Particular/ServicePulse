<script setup lang="ts">
import { computed } from "vue";
import { storeToRefs } from "pinia";
import PageBanner, { type BannerMessage } from "@/components/PageBanner.vue";
import routeLinks from "@/router/routeLinks";
import useDataMigrationStoreAutoRefresh from "@/composables/useDataMigrationStoreAutoRefresh";
import { failedSentence, failedWhileCopyingSentence, notStartedSentence, pausedSentence, stoppedCopierAdvice } from "@/components/datamigration/migrationText";

const { store } = useDataMigrationStoreAutoRefresh();
const { response, showDashboardBanner, optionalCounts, phaseKind, failedCanRetry, severity } = storeToRefs(store);
const needsAttention = "Data migration needs attention";

const message = computed<BannerMessage | null>(() => {
  if (!showDashboardBanner.value || !response.value) {
    return null;
  }

  const categoriesDone = `${optionalCounts.value.done} of ${optionalCounts.value.total} categories done.`;
  switch (phaseKind.value) {
    case "copierStopped":
      return { title: "Data migration cannot reach RavenDB", description: `The background copy stopped. ${stoppedCopierAdvice}` };
    case "failedWhileCopying":
      return { title: needsAttention, description: failedWhileCopyingSentence(store.namesIn("failed"), failedCanRetry.value) };
    case "notStarted":
      return { title: "Data migration waiting to start", description: notStartedSentence(optionalCounts.value.not_started, optionalCounts.value.total) };
    case "waiting":
      return { title: "Data migration in progress", description: categoriesDone };
    case "copying":
      return { title: "Data migration in progress", description: `ServiceControl is copying data from RavenDB in the background. ${categoriesDone}` };
    case "paused":
      return { title: "Data migration paused", description: pausedSentence(store.namesIn("paused")) };
    case "cancelling":
      return { title: "Data migration is being cancelled", description: "The remaining categories are being abandoned." };
    case "failed":
      return { title: needsAttention, description: failedSentence(store.namesIn("failed"), failedCanRetry.value) };
    case "finished":
      return { title: "Data migration finished", description: "Check the result and mark the migration complete on the Data migration page." };
    default:
      return null;
  }
});
</script>

<template>
  <div class="data-migration-banner" role="status">
    <PageBanner v-if="message" :message="message" :severity="severity === 'warning' ? 'warning' : 'info'" show-action action-label="View data migration" :action-to="routeLinks.dataMigration" />
  </div>
</template>

<style scoped>
.data-migration-banner :deep(.capability-banner) {
  margin: 0 0 1rem;
}
</style>
