<script setup lang="ts">
import { computed } from "vue";
import LicenseNotExpired from "@/components/LicenseNotExpired.vue";
import NoData from "@/components/NoData.vue";
import LoadingSpinner from "@/components/LoadingSpinner.vue";
import ExternalLink from "@/components/ExternalLink.vue";
import FAIcon from "@/components/FAIcon.vue";
import MigrationOverview from "@/components/datamigration/MigrationOverview.vue";
import OptionalCategoryCard from "@/components/datamigration/OptionalCategoryCard.vue";
import RequiredCategoryTable from "@/components/datamigration/RequiredCategoryTable.vue";
import CancelMigrationSection from "@/components/datamigration/CancelMigrationSection.vue";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatInstant } from "@/components/datamigration/copiesFrom";

const store = useDataMigrationStore();
const { zone } = useTimestampZone();

const offersCancel = computed(() => store.response?.available_actions.includes("cancel") ?? false);
const backgroundSummary = computed(() => {
  const counts = store.optionalCounts;
  return [
    `${counts.done} of ${counts.total} Done`,
    counts.not_started ? `${counts.not_started} Not started` : "",
    counts.copying ? `${counts.copying} Copying` : "",
    counts.paused ? `${counts.paused} Paused` : "",
    counts.failed ? `${counts.failed} Failed` : "",
    counts.abandoned ? `${counts.abandoned} Abandoned` : "",
  ]
    .filter(Boolean)
    .join(", ");
});
const staleText = computed(() => (store.isStale && store.lastLoadError ? `Last update failed at ${formatInstant(store.lastLoadError.at, zone.value)}; showing the last known state.` : ""));
</script>

<template>
  <LicenseNotExpired>
    <div class="container data-migration-view">
      <div class="row">
        <div class="col-sm-12">
          <h1>Data migration</h1>
          <p class="stale-line" role="status">{{ staleText }}</p>
        </div>
      </div>

      <div class="row">
        <div class="col-sm-12">
          <div v-if="store.availability === 'unsupported'" class="not-supported">
            <div>
              <div class="text-center message">
                <p>This version of ServiceControl does not report data migration progress.</p>
                <p><ExternalLink href="https://particular.net/downloads">Update ServiceControl to the latest version</ExternalLink></p>
              </div>
            </div>
          </div>

          <NoData v-else-if="store.availability === 'not-applicable' || store.response?.phase === 'none'" message="This ServiceControl instance has no data migration." />

          <section v-else-if="store.availability === 'forbidden'" class="state-panel" aria-labelledby="migration-forbidden">
            <h2 id="migration-forbidden">Access denied</h2>
            <p>You don't have permission to view the data migration.</p>
          </section>

          <section v-else-if="store.availability === 'unreachable' && !store.response" class="state-panel state-panel-error" aria-labelledby="migration-unreachable">
            <h2 id="migration-unreachable"><FAIcon :icon="faTriangleExclamation" class="state-panel-icon" /> Data migration status unavailable</h2>
            <p>ServiceControl did not answer, so the state of the data migration is unknown. ServicePulse keeps trying.</p>
            <p v-if="store.lastLoadError" class="state-panel-detail">{{ store.lastLoadError.message }}</p>
          </section>

          <div v-else-if="store.response" class="migration-page">
            <MigrationOverview />

            <section v-if="store.optionalCategories.length > 0" class="background-copy" aria-labelledby="background-copy-heading">
              <h2 id="background-copy-heading" class="section-heading">
                <span>Background copy</span>
                <span class="section-summary">{{ backgroundSummary }}</span>
              </h2>
              <div class="category-list">
                <OptionalCategoryCard v-for="category in store.optionalCategories" :key="category.category_id" :category="category" />
              </div>
            </section>

            <RequiredCategoryTable v-if="store.requiredCategories.length > 0" />

            <CancelMigrationSection v-if="offersCancel" />
          </div>

          <LoadingSpinner v-else />
        </div>
      </div>
    </div>
  </LicenseNotExpired>
</template>

<style scoped>
@import "@/components/notsupported.css";

.data-migration-view {
  padding-bottom: 2rem;
}

.stale-line {
  margin: 0 0 1rem;
  padding: 0.5rem 0.75rem;
  border-left: 4px solid var(--bs-warning);
  background: #fffdf2;
  color: #354243;
}

.stale-line:empty {
  margin: 0;
  padding: 0;
  border: 0;
}

.migration-page {
  display: grid;
  gap: 1.75rem;
}

.section-heading {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.75rem;
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
  font-weight: 700;
}

.section-summary {
  color: #4c5b5c;
  font-size: 0.9375rem;
  font-weight: 400;
}

.category-list {
  background: #fff;
  border: 1px solid #dfe7e8;
  border-radius: 8px;
}

.state-panel {
  padding: 1.25rem;
  background: #fff;
  border: 1px solid #dfe7e8;
  border-radius: 8px;
}

.state-panel h2 {
  margin: 0 0 0.5rem;
  font-size: 1.25rem;
}

.state-panel p {
  margin: 0;
}

.state-panel p + p {
  margin-top: 0.5rem;
}

.state-panel-error {
  border-left: 4px solid var(--bs-warning);
  background: #fffdf2;
}

.state-panel-icon {
  color: var(--bs-warning);
}

.state-panel-detail {
  color: #617071;
  overflow-wrap: anywhere;
}
</style>
