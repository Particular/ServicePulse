<script setup lang="ts">
import { computed } from "vue";
import PageBanner, { type BannerMessage } from "@/components/PageBanner.vue";
import routeLinks from "@/router/routeLinks";
import useDataMigrationStoreAutoRefresh from "@/composables/useDataMigrationStoreAutoRefresh";
import { failedSentence, failedWhileCopyingSentence, notStartedSentence, pausedSentence, stoppedCopierAdvice } from "@/components/datamigration/migrationText";

const { store } = useDataMigrationStoreAutoRefresh();
const namesIn = (state: string) => store.optionalCategories.filter((category) => category.operator_state === state).map((category) => store.labelFor(category.category_id));
const needsAttention = "Data migration needs attention";

const message = computed<BannerMessage | null>(() => {
  const status = store.response;
  if (!store.showDashboardBanner || !status) {
    return null;
  }

  if (store.copierStopped) {
    return { title: "Data migration cannot reach RavenDB", description: `The background copy stopped. ${stoppedCopierAdvice}` };
  }
  if (store.failedWhileCopying) {
    return { title: needsAttention, description: failedWhileCopyingSentence(namesIn("failed"), store.failedCanRetry) };
  }

  const categoriesDone = `${store.optionalCounts.done} of ${store.optionalCounts.total} categories done.`;
  switch (status.phase) {
    case "notStarted":
      return { title: "Data migration waiting to start", description: notStartedSentence(store.optionalCounts.not_started, store.optionalCounts.total) };
    case "waiting":
      return { title: "Data migration in progress", description: categoriesDone };
    case "copying":
      return { title: "Data migration in progress", description: `ServiceControl is copying data from RavenDB in the background. ${categoriesDone}` };
    case "paused":
      return { title: "Data migration paused", description: pausedSentence(namesIn("paused")) };
    case "cancelling":
      return { title: "Data migration is being cancelled", description: "The remaining categories are being abandoned." };
    case "failed":
      return { title: needsAttention, description: failedSentence(namesIn("failed"), store.failedCanRetry) };
    case "finished":
      return { title: "Data migration finished", description: "Check the result and mark the migration complete on the Data migration page." };
    default:
      return null;
  }
});
</script>

<template>
  <div class="data-migration-banner" role="status">
    <PageBanner v-if="message" :message="message" :severity="store.severity === 'warning' ? 'warning' : 'info'" show-action action-label="View data migration" :action-to="routeLinks.dataMigration" />
  </div>
</template>

<style scoped>
.data-migration-banner :deep(.capability-banner) {
  margin: 0 0 1rem;
}
</style>
