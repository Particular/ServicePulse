<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch, type ComponentPublicInstance } from "vue";
import { storeToRefs } from "pinia";
import StateBadge from "@/components/StateBadge.vue";
import ProgressBar from "@/components/ProgressBar.vue";
import AdaptiveTimestamp from "@/components/AdaptiveTimestamp.vue";
import TimeSince from "@/components/TimeSince.vue";
import ActionButton from "@/components/ActionButton.vue";
import InlineConfirm from "@/components/InlineConfirm.vue";
import PermissionGate from "@/components/PermissionGate.vue";
import FAIcon from "@/components/FAIcon.vue";
import CollapsePanel from "@/components/CollapsePanel.vue";
import CategoryCopiesFrom from "@/components/datamigration/CategoryCopiesFrom.vue";
import StartCategoryDialog from "@/components/datamigration/StartCategoryDialog.vue";
import { faChevronDown, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";
import { TYPE } from "vue-toastification";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useShowToast } from "@/composables/toast";
import { showActionFailure } from "@/components/datamigration/migrationToasts";
import { useTimestampZone } from "@/composables/timestampZone";
import { partsText, progressParts } from "@/components/datamigration/copiesFrom";
import { categoryBadge, errorRecordedText, notCopyableText, skipReasonLabel, timeLeftText, waitsForText } from "@/components/datamigration/migrationText";
import { categoryLabel, categoryPercent, processedCount, type MigrationCategoryAction, type NormalizedMigrationCategory, type NormalizedMigrationCopyRange } from "@/resources/DataMigration";

const props = defineProps<{ category: NormalizedMigrationCategory }>();

const store = useDataMigrationStore();
const { orderedCategories, canChangeCopiesFromRoute } = storeToRefs(store);
const { zone } = useTimestampZone();
const heading = useTemplateRef<HTMLHeadingElement>("heading");
const actionButtons = new Map<MigrationCategoryAction, InstanceType<typeof ActionButton>>();
const showDetails = ref(false);
const showStartDialog = ref(false);
const confirmingAbandon = ref(false);
const abandonConfirm = useTemplateRef<InstanceType<typeof InlineConfirm>>("abandonConfirm");
const changeCount = ref(0);

watch(
  () => props.category.operator_state,
  () => changeCount.value++
);

const offersAbandon = computed(() => props.category.available_actions.includes("abandon"));
const showAbandonConfirm = computed(() => confirmingAbandon.value && offersAbandon.value);

watch(
  offersAbandon,
  async (offered) => {
    if (offered || !confirmingAbandon.value) {
      return;
    }
    const hadFocus = abandonConfirm.value?.hasFocus() ?? false;
    confirmingAbandon.value = false;
    if (hadFocus) {
      await nextTick();
      heading.value?.focus();
    }
  },
  { flush: "pre" }
);

const actionOrder: MigrationCategoryAction[] = ["start", "resume", "pause", "retry", "abandon"];
const actionLabels: Record<MigrationCategoryAction, string> = { start: "Start", resume: "Resume", pause: "Pause", retry: "Retry", abandon: "Abandon" };

const id = computed(() => `migration-category-${props.category.category_id}`);
const headingId = computed(() => `${id.value}-heading`);
const badgeId = computed(() => `${id.value}-state`);
const label = computed(() => categoryLabel(props.category.category_id));
const badge = computed(() => categoryBadge(props.category));
const required = computed(() => props.category.kind !== "optional");
const settled = computed(() => props.category.operator_state === "done" || props.category.operator_state === "abandoned");
const percent = computed(() => (settled.value ? undefined : categoryPercent(props.category)));
const timeLeft = computed(() => store.timeLeftFor(props.category));
const withRange = computed(() => (props.category.copy_range ? (props.category as NormalizedMigrationCategory & { copy_range: NormalizedMigrationCopyRange }) : null));
const skipCount = computed(() => props.category.skip_reasons.reduce((total, reason) => total + reason.count, 0));
const progressText = computed(() => {
  const parts = progressParts(props.category, zone.value);
  return parts ? partsText(parts) : "";
});
const notCopyable = computed(() => notCopyableText(props.category));
const waitsFor = computed(() => {
  const { operator_state, must_follow } = props.category;
  const predecessor = operator_state === "waiting" && must_follow ? orderedCategories.value.find((category) => category.category_id === must_follow) : undefined;
  return predecessor ? waitsForText(categoryLabel(predecessor.category_id), predecessor.operator_state) : null;
});
const summary = computed(() => {
  const { skipped_count, source_total, operator_state, started_at } = props.category;
  const hasTotal = typeof source_total === "number" && source_total > 0;
  if (operator_state === "notStarted") {
    return hasTotal ? `0 of ${source_total.toLocaleString()}` : "";
  }
  if (operator_state === "abandoned" && !started_at) {
    return "";
  }
  const skipped = skipped_count > 0 ? `${skipped_count.toLocaleString()} skipped` : "";
  if (operator_state === "done") {
    return skipped;
  }
  const processed = processedCount(props.category).toLocaleString();
  const progress = hasTotal ? `${processed} of ${source_total.toLocaleString()}` : `${processed} copied`;
  return [progress, skipped].filter(Boolean).join(", ");
});
const actions = computed(() =>
  actionOrder
    .filter((action) => props.category.available_actions.includes(action))
    .map((action) => ({
      action,
      buttonId: buttonId(action),
      text: actionLabels[action],
      allowed: store.canCallCategoryAction(action),
      loading: store.isInFlight(action, props.category.category_id),
    }))
);

function buttonId(action: MigrationCategoryAction) {
  return `${id.value}-${action}`;
}

async function settleFocus(succeeded: boolean, action: MigrationCategoryAction) {
  await nextTick();
  const entry = actions.value.find((candidate) => candidate.action === action);
  const button = actionButtons.get(action);
  if (!succeeded && button && entry && entry.allowed && !entry.loading) {
    button.focus();
    return;
  }
  heading.value?.focus();
}

function setActionButton(action: MigrationCategoryAction, instance: Element | ComponentPublicInstance | null) {
  if (instance) {
    actionButtons.set(action, instance as InstanceType<typeof ActionButton>);
  } else {
    actionButtons.delete(action);
  }
}

async function run(action: MigrationCategoryAction) {
  switch (action) {
    case "start":
      if (withRange.value) {
        showStartDialog.value = true;
        return;
      }
      await settleFocus(await perform(action), action);
      return;
    case "abandon":
      confirmingAbandon.value = true;
      return;
    default:
      await settleFocus(await perform(action), action);
  }
}

async function perform(action: MigrationCategoryAction) {
  const result = await store[action](props.category.category_id);
  if (!result.ok) {
    showActionFailure(`Could not ${action} ${label.value}`, result);
  }
  return result.ok;
}

async function closeStartDialog(started: boolean) {
  showStartDialog.value = false;
  await settleFocus(started, "start");
}

async function confirmAbandon() {
  const succeeded = await perform("abandon");
  if (succeeded) {
    useShowToast(TYPE.SUCCESS, "Category abandoned", `${label.value} is abandoned. The records it copied stay in the SQL database.`);
  }
  confirmingAbandon.value = false;
  await settleFocus(succeeded, "abandon");
}

async function keepCategory() {
  confirmingAbandon.value = false;
  await settleFocus(false, "abandon");
}
</script>

<template>
  <article class="category-row" :class="{ settled }" :aria-labelledby="headingId">
    <span v-if="changeCount > 0" :key="changeCount" class="row-flash" aria-hidden="true"></span>
    <header class="category-header">
      <div class="category-title">
        <h3 :id="headingId" ref="heading" class="category-name" tabindex="-1" :aria-describedby="badgeId">{{ label }}</h3>
        <span v-if="summary && !required" class="category-summary">{{ summary }}</span>
      </div>
      <div class="category-tools">
        <div v-if="!required && actions.length > 0 && !showAbandonConfirm" class="category-actions">
          <PermissionGate v-for="entry in actions" :key="entry.action" :allowed="entry.allowed" :reason="`You don't have permission to ${entry.action} migration categories.`">
            <ActionButton :id="entry.buttonId" :ref="(instance) => setActionButton(entry.action, instance)" size="sm" :aria-label="`${entry.text} ${label}`" :disabled="!entry.allowed" :loading="entry.loading" @click="run(entry.action)">{{
              entry.text
            }}</ActionButton>
          </PermissionGate>
        </div>
        <StateBadge :id="badgeId" :variant="badge.variant" :label="badge.label" />
        <button type="button" class="details-toggle" :aria-expanded="showDetails" :aria-controls="`${id}-details`" :aria-label="`Details for ${label}`" @click="showDetails = !showDetails">
          <span>Details</span>
          <FAIcon class="toggle-chevron" :class="{ expanded: showDetails }" :icon="faChevronDown" />
        </button>
      </div>
    </header>

    <template v-if="!required">
      <InlineConfirm
        v-if="showAbandonConfirm"
        ref="abandonConfirm"
        :heading="`Abandon ${label}?`"
        :heading-level="4"
        confirm-label="Yes, abandon it"
        cancel-label="Don't abandon"
        :loading="store.isInFlight('abandon', category.category_id)"
        @confirm="confirmAbandon"
        @cancel="keepCategory"
      >
        <p>The records it copied stay in the SQL database, and the rest are not copied. Abandon is final: nothing copies this category again.</p>
      </InlineConfirm>

      <p v-if="notCopyable" class="category-note">{{ notCopyable }}</p>
      <p v-if="waitsFor" class="category-note">{{ waitsFor }}</p>

      <div v-if="percent !== undefined" class="progress-row">
        <ProgressBar :value="percent" :label="`${label} progress`" />
        <span class="progress-text">
          <span>{{ percent }}%</span>
          <span v-if="timeLeft !== undefined" class="time-left">{{ timeLeftText(timeLeft) }}</span>
        </span>
      </div>

      <CategoryCopiesFrom v-if="withRange" :show-progress="false" :category="withRange" :label="label" :change-allowed="canChangeCopiesFromRoute" :heading-id="headingId" @focus-heading="heading?.focus()" />

      <div v-if="category.has_error" class="error-note">
        <h4><FAIcon :icon="faTriangleExclamation" class="note-icon" /> Error</h4>
        <p class="error-text">{{ category.last_error ?? errorRecordedText }}</p>
      </div>
    </template>

    <CollapsePanel :id="`${id}-details`" :open="showDetails">
      <div class="details-body">
        <p v-if="progressText" class="progress-sentence">{{ progressText }}</p>

        <dl class="counts">
          <div>
            <dt>Copied</dt>
            <dd>{{ category.copied_count.toLocaleString() }}</dd>
          </div>
          <div>
            <dt>Skipped</dt>
            <dd>{{ category.skipped_count.toLocaleString() }}</dd>
          </div>
          <div>
            <dt>Already present</dt>
            <dd>{{ category.already_present_count.toLocaleString() }}</dd>
          </div>
          <div v-if="category.started_at">
            <dt>Started</dt>
            <dd><AdaptiveTimestamp :date-utc="category.started_at" part="absolute" /></dd>
          </div>
          <div v-if="category.last_progress_at">
            <dt>Last progress</dt>
            <dd><TimeSince :date-utc="category.last_progress_at" /></dd>
          </div>
          <div v-if="category.settled_at">
            <dt>Completed</dt>
            <dd><AdaptiveTimestamp :date-utc="category.settled_at" part="absolute" /></dd>
          </div>
        </dl>

        <div v-if="category.skip_reasons.length > 0" class="skip-reasons">
          <h4>Skip reasons ({{ skipCount.toLocaleString() }})</h4>
          <ul :id="`${id}-skip-reasons`" class="skip-reason-list">
            <li v-for="reason in category.skip_reasons" :key="reason.reason">{{ skipReasonLabel(reason.reason) }}: {{ reason.count.toLocaleString() }}<template v-if="reason.benign"> (harmless)</template></li>
          </ul>
        </div>
      </div>
    </CollapsePanel>

    <template v-if="!required">
      <Teleport to="#modalDisplay">
        <StartCategoryDialog v-if="showStartDialog" :category-id="category.category_id" :label="label" @close="closeStartDialog(false)" @started="closeStartDialog(true)" />
      </Teleport>
    </template>
  </article>
</template>

<style scoped>
.category-row {
  position: relative;
  display: grid;
  gap: 0.625rem;
  padding: 0.875rem 1.125rem;
}

.category-row + .category-row {
  border-top: 1px solid #e6ecec;
}

.category-header {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem 1rem;
  min-height: 31px;
}

.category-title {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.375rem 0.75rem;
  min-width: 0;
}

.category-name {
  margin: 0;
  font-size: 1rem;
  font-weight: 700;
  color: #243435;
}

.category-summary {
  color: #617071;
  font-variant-numeric: tabular-nums;
}

.category-actions {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem;
}

.category-tools {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.5rem 1rem;
}

.progress-sentence {
  margin: 0;
  color: #354243;
}

.category-note {
  margin: 0;
  color: #617071;
}

.progress-row {
  display: grid;
  grid-template-columns: minmax(0, 1fr) auto;
  align-items: center;
  gap: 0.75rem;
}

.progress-text {
  display: inline-flex;
  flex-wrap: wrap;
  gap: 0 0.75rem;
  color: #4c5b5c;
  font-weight: 700;
}

.time-left {
  font-weight: 400;
}

.error-note {
  display: grid;
  gap: 0.25rem;
  padding: 0.625rem 0.875rem;
  border-radius: 6px;
  background: #fffdf2;
}

.error-note h4 {
  margin: 0;
  font-size: 0.875rem;
  font-weight: 700;
  color: #4c5b5c;
}

.error-note p {
  margin: 0;
}

.note-icon {
  color: var(--bs-warning);
}

.error-text {
  color: #2c3839;
  overflow-wrap: anywhere;
}

.details-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  min-height: 24px;
  padding: 0;
  border: 0;
  background: none;
  color: var(--sp-blue);
  font-size: 0.875rem;
  font-weight: 700;
  cursor: pointer;
}

.details-toggle:focus-visible {
  outline: 2px solid var(--sp-blue);
  outline-offset: 2px;
}

.toggle-chevron {
  font-size: 10px;
}

.row-flash {
  position: absolute;
  inset: 0;
  pointer-events: none;
  background: color-mix(in srgb, var(--sp-blue) 14%, transparent);
  opacity: 0;
}

.category-row:first-child .row-flash {
  border-radius: 8px 8px 0 0;
}

.category-row:last-child .row-flash {
  border-radius: 0 0 8px 8px;
}

.category-row:only-child .row-flash {
  border-radius: 8px;
}

.toggle-chevron.expanded {
  transform: rotate(180deg);
}

.details-body {
  display: grid;
  gap: 0.75rem;
  padding: 0.75rem 1rem;
  border-radius: 6px;
  background: #f6f9f9;
}

.counts {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 2rem;
  margin: 0;
}

.counts dt {
  color: #4c5b5c;
  font-size: 0.8125rem;
  font-weight: 700;
}

.counts dd {
  margin: 0;
  color: #243435;
  font-variant-numeric: tabular-nums;
}

.skip-reasons h4 {
  margin: 0 0 0.25rem;
  color: #4c5b5c;
  font-size: 0.8125rem;
  font-weight: 700;
}

.skip-reason-list {
  margin: 0;
  padding-left: 1.25rem;
  color: #354243;
}

@keyframes row-flash {
  from {
    opacity: 1;
  }

  to {
    opacity: 0;
  }
}

@media (prefers-reduced-motion: no-preference) {
  .toggle-chevron {
    transition: transform var(--sp-motion-duration) var(--sp-motion-ease);
  }

  .row-flash {
    animation: row-flash 1.5s ease-out forwards;
  }
}
</style>
