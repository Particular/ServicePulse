<script setup lang="ts">
import { computed, useTemplateRef, watch } from "vue";
import { storeToRefs } from "pinia";
import { useRouter } from "vue-router";
import LicenseNotExpired from "@/components/LicenseNotExpired.vue";
import LoadingSpinner from "@/components/LoadingSpinner.vue";
import ExternalLink from "@/components/ExternalLink.vue";
import FAIcon from "@/components/FAIcon.vue";
import MigrationOverview from "@/components/datamigration/MigrationOverview.vue";
import CategoryRow from "@/components/datamigration/CategoryRow.vue";
import CancelMigrationSection from "@/components/datamigration/CancelMigrationSection.vue";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import useDataMigrationStoreAutoRefresh from "@/composables/useDataMigrationStoreAutoRefresh";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";
import { useTimestampZone } from "@/composables/timestampZone";
import { useDateFormatter } from "@/composables/dateFormatter";

const { store } = useDataMigrationStoreAutoRefresh();
const { availability, response, allCounts, isStale, lastLoadedAt, lastLoadError, orderedCategories } = storeToRefs(store);
const { zone } = useTimestampZone();
const { formatDate } = useDateFormatter();
const router = useRouter();

const noMigration = computed(() => availability.value === "not-applicable" || response.value?.phase === "none");
watch(
  noMigration,
  (none) => {
    if (none) {
      router.replace("/");
    }
  },
  { immediate: true }
);

const overview = useTemplateRef<InstanceType<typeof MigrationOverview>>("overview");

const offersCancel = computed(() => response.value?.available_actions.includes("cancel") ?? false);
watch(
  offersCancel,
  (offered, wasOffered) => {
    if (wasOffered && !offered && store.isInFlight("cancel")) {
      overview.value?.focusPhase();
    }
  },
  { flush: "post" }
);
const categoriesSummary = computed(() => {
  const counts = allCounts.value;
  return [
    `${counts.done} of ${counts.total} Done`,
    counts.not_started ? `${counts.not_started} Not started` : "",
    counts.copying ? `${counts.copying} Copying` : "",
    counts.waiting ? `${counts.waiting} Waiting` : "",
    counts.paused ? `${counts.paused} Paused` : "",
    counts.failed ? `${counts.failed} Failed` : "",
    counts.abandoned ? `${counts.abandoned} Abandoned` : "",
  ]
    .filter(Boolean)
    .join(", ");
});
const staleText = computed(() =>
  isStale.value && lastLoadedAt.value ? `ServiceControl did not answer. Showing the last known state, loaded ${formatDate(lastLoadedAt.value, { showLocalTime: zone.value === "local", showUtcTime: zone.value === "utc" })}.` : ""
);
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
          <div v-if="availability === 'unsupported'" class="not-supported">
            <div>
              <div class="text-center message">
                <p>Data migration requires ServiceControl {{ minimumSCVersionForDataMigration }} or later.</p>
                <p><ExternalLink href="https://particular.net/downloads">Update ServiceControl to the latest version</ExternalLink></p>
              </div>
            </div>
          </div>

          <template v-else-if="noMigration" />

          <section v-else-if="availability === 'forbidden'" class="state-panel" aria-labelledby="migration-forbidden">
            <h2 id="migration-forbidden">Access denied</h2>
            <p>You don't have permission to view the data migration.</p>
          </section>

          <section v-else-if="availability === 'unreachable' && !response" class="state-panel state-panel-error" aria-labelledby="migration-unreachable">
            <h2 id="migration-unreachable"><FAIcon :icon="faTriangleExclamation" class="state-panel-icon" /> Data migration status unavailable</h2>
            <p>ServiceControl did not answer, so the state of the data migration is unknown. ServicePulse keeps trying.</p>
            <p v-if="lastLoadError" class="state-panel-detail">{{ lastLoadError.message }}</p>
          </section>

          <div v-else-if="response" class="migration-page">
            <MigrationOverview ref="overview" />

            <section v-if="orderedCategories.length > 0" class="categories" aria-labelledby="categories-heading">
              <h2 id="categories-heading" class="section-heading">
                <span>Categories</span>
                <span class="section-summary">{{ categoriesSummary }}</span>
              </h2>
              <TransitionGroup name="category-reorder" tag="div" class="category-list">
                <CategoryRow v-for="category in orderedCategories" :key="category.category_id" :category="category" />
              </TransitionGroup>
            </section>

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

@media (prefers-reduced-motion: no-preference) {
  .category-reorder-move {
    z-index: 1;
    background: #fff;
    box-shadow: 0 2px 8px rgb(0 0 0 / 12%);
    transition: transform var(--sp-motion-duration) var(--sp-motion-ease);
  }
}
</style>
