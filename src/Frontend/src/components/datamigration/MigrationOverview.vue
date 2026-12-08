<script setup lang="ts">
import { computed, useTemplateRef } from "vue";
import StatusIcon, { type StatusType } from "@/components/StatusIcon.vue";
import AdaptiveTimestamp from "@/components/AdaptiveTimestamp.vue";
import TimeSince from "@/components/TimeSince.vue";
import FAIcon from "@/components/FAIcon.vue";
import { faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { fadeInTransitionHooks } from "@/composables/fadeInTransition";
import { collapseTransitionHooks } from "@/composables/collapseTransition";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import AcknowledgeMigrationSection from "@/components/datamigration/AcknowledgeMigrationSection.vue";
import { errorRecordedText, failedSentence, failedWhileCopyingSentence, joinNames, pausedSentence, stoppedCopierAdvice } from "@/components/datamigration/migrationText";

const store = useDataMigrationStore();
const acknowledgeHooks = collapseTransitionHooks("0.5rem");

const status = computed(() => store.response);
const phase = computed(() => status.value?.phase ?? null);
const labelsOf = (rows: typeof store.optionalCategories) => rows.map((category) => store.labelFor(category.category_id));
const anyCopyRange = computed(() => (status.value?.categories ?? []).some((category) => category.copy_range !== null));
const offersAcknowledge = computed(() => status.value?.available_actions.includes("acknowledge") ?? false);
const datesLocked = computed(() => (anyCopyRange.value ? " Copy dates can no longer change." : ""));
const namesIn = (state: string) => labelsOf(store.optionalCategories.filter((category) => category.operator_state === state));

const phaseState = computed<{ icon: StatusType; title: string; detail: string }>(() => {
  if (store.copierStopped) {
    return { icon: "warning", title: "The background copy stopped", detail: `It stopped on an error. ${stoppedCopierAdvice}` };
  }
  if (store.failedWhileCopying) {
    return { icon: "warning", title: "Needs attention", detail: failedWhileCopyingSentence(namesIn("failed"), store.failedCanRetry) };
  }

  switch (phase.value) {
    case "notStarted":
      return { icon: "info", title: "Waiting to start", detail: "No background category is copying. Start or abandon each one below. SQL retention deletes nothing until every category is Done or Abandoned." };
    case "waiting":
      return { icon: "info", title: "Waiting to copy", detail: "This version of ServiceControl cannot copy the categories that are left." };
    case "copying":
      return { icon: "info", title: "Copying in the background", detail: "ServiceControl keeps working as usual while it copies the remaining categories from RavenDB." };
    case "paused":
      return { icon: "info", title: "Paused", detail: pausedSentence(namesIn("paused")) };
    case "cancelling":
      return { icon: "info", title: "Being cancelled", detail: `The remaining categories are being abandoned.${datesLocked.value}` };
    case "failed":
      return { icon: "warning", title: "Needs attention", detail: failedSentence(namesIn("failed"), store.failedCanRetry) };
    case "finished": {
      const names = namesIn("abandoned");
      const outcome = names.length === 0 ? "Every category was copied." : `${joinNames(names)} ${names.length === 1 ? "was" : "were"} abandoned.`;
      return { icon: "success", title: "Migration finished", detail: `${outcome}${datesLocked.value}` };
    }
    default:
      return { icon: "info", title: "Data migration", detail: "" };
  }
});

const recordsText = computed(() => {
  const { processed, total, hasTotal, atLeast, visible } = store.optionalRecords;
  if (!visible) {
    return "";
  }
  if (!hasTotal) {
    return `${processed.toLocaleString()} records copied`;
  }
  return `${processed.toLocaleString()} of ${atLeast ? "at least " : ""}${total.toLocaleString()} records`;
});

const startedAt = computed(() => earliest((status.value?.categories ?? []).map((category) => category.started_at)));
const lastProgressAt = computed(() => latest(store.optionalCategories.map((category) => category.last_progress_at)));

const phaseHeading = useTemplateRef<HTMLHeadingElement>("phaseHeading");

defineExpose({ focusPhase });

function focusPhase() {
  phaseHeading.value?.focus();
}

function earliest(values: (string | null)[]) {
  return values.filter((value): value is string => value !== null).sort((first, second) => Date.parse(first) - Date.parse(second))[0] ?? null;
}

function latest(values: (string | null)[]) {
  return values.filter((value): value is string => value !== null).sort((first, second) => Date.parse(second) - Date.parse(first))[0] ?? null;
}
</script>

<template>
  <section class="overview" :class="phaseState.icon" aria-labelledby="migration-phase">
    <h2 id="migration-phase" ref="phaseHeading" class="phase-line" tabindex="-1">
      <Transition name="phase-fade" v-bind="fadeInTransitionHooks">
        <span :key="`${phaseState.icon}:${phaseState.title}`" class="phase-heading">
          <StatusIcon :status="phaseState.icon" :show-message="false" />
          <span>{{ phaseState.title }}</span>
        </span>
      </Transition>
    </h2>
    <Transition name="phase-fade" v-bind="fadeInTransitionHooks">
      <p v-if="phaseState.detail" :key="phaseState.detail" class="phase-detail">{{ phaseState.detail }}</p>
    </Transition>
    <p v-if="recordsText" class="phase-records">{{ recordsText }}</p>
    <p v-if="startedAt || lastProgressAt" class="phase-meta">
      <span v-if="startedAt">Started <AdaptiveTimestamp :date-utc="startedAt" part="absolute" /></span>
      <span v-if="lastProgressAt">Last progress <TimeSince :date-utc="lastProgressAt" /></span>
    </p>

    <section v-if="status?.copier.has_error" class="copier-error" aria-labelledby="copier-error-heading">
      <h3 id="copier-error-heading"><FAIcon :icon="faTriangleExclamation" class="copier-error-icon" /> Background copy error</h3>
      <p>{{ status.copier.last_error ?? errorRecordedText }}</p>
    </section>

    <Transition name="sp-collapse" v-bind="acknowledgeHooks">
      <AcknowledgeMigrationSection v-if="offersAcknowledge" />
    </Transition>
  </section>
</template>

<style scoped>
.overview {
  display: grid;
  gap: 0.5rem;
  padding: 1rem 1.25rem;
  background: #fff;
  border: 1px solid #dfe7e8;
  border-left: 4px solid var(--sp-blue);
  border-radius: 8px;
}

.overview.warning {
  border-left-color: var(--bs-warning);
}

.overview.success {
  border-left-color: var(--bs-success);
}

.phase-line {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin: 0;
  font-size: 1.25rem;
  font-weight: 700;
  color: #243435;
}

.phase-heading {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.phase-line:focus-visible {
  outline: 2px solid var(--sp-blue);
  outline-offset: 4px;
}

.phase-detail {
  margin: 0;
  color: #354243;
  max-width: 60rem;
}

.phase-records {
  margin: 0;
  color: #354243;
  font-variant-numeric: tabular-nums;
}

.phase-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.25rem 1.5rem;
  margin: 0;
  color: #617071;
  font-size: 0.875rem;
}

.copier-error {
  display: grid;
  gap: 0.375rem;
  margin-top: 0.25rem;
  padding: 0.75rem 1rem;
  border-radius: 6px;
  background: #fffdf2;
}

.copier-error h3 {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 700;
  color: #4c5b5c;
}

.copier-error p {
  margin: 0;
  overflow-wrap: anywhere;
}

.copier-error-icon {
  color: var(--bs-warning);
}

@media (prefers-reduced-motion: no-preference) {
  .phase-fade-enter-active {
    transition: opacity var(--sp-motion-duration) var(--sp-motion-ease);
  }

  .phase-fade-enter-from {
    opacity: 0;
  }
}
</style>
