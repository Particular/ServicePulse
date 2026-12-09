<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { storeToRefs } from "pinia";
import ModalDialog from "@/components/ModalDialog.vue";
import ActionButton from "@/components/ActionButton.vue";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useTimestampZone } from "@/composables/timestampZone";
import { useDateFormatter } from "@/composables/dateFormatter";
import { TYPE } from "vue-toastification";
import { useShowToast } from "@/composables/toast";
import {
  boundKey,
  changedUnderneathText,
  copiesFromChangedMessage,
  currentStateParts,
  dayOf,
  evaluateCopiesFromDraft,
  lockSentence,
  storedDay,
  storedMode,
  zoneLabel,
  type CategoryWithCopyRange,
  type CopiesFromMode,
} from "@/components/datamigration/copiesFrom";
import { formatCopiesFrom, formatDay } from "@/composables/migrationDateFormat";

const props = defineProps<{
  categoryId: string;
  label: string;
}>();

const emit = defineEmits<{ close: []; changed: [] }>();

const store = useDataMigrationStore();
const { response, copierStopped } = storeToRefs(store);
const { zone } = useTimestampZone();
const { formatDate, formatDateTooltip } = useDateFormatter();

const category = computed(() => response.value?.categories.find((row) => row.category_id === props.categoryId));
const withRange = computed(() => (category.value?.copy_range ? (category.value as CategoryWithCopyRange) : null));
const range = computed(() => withRange.value?.copy_range ?? null);

const closeButton = useTemplateRef<InstanceType<typeof ActionButton>>("closeButton");
const dayInput = useTemplateRef<HTMLInputElement>("dayInput");
const mode = ref<CopiesFromMode>(range.value ? storedMode(range.value) : "date");
const day = ref(range.value ? (storedDay(range.value, zone.value) ?? "") : "");
const edited = ref(false);
const error = ref("");
const changedNotice = ref("");
const openedWith = ref(range.value ? boundKey(range.value) : "");
const submitting = computed(() => store.isInFlight("copiesFrom", props.categoryId));

const locked = computed(() => !range.value || !range.value.changeable);
const minDay = computed(() => (range.value?.earliest ? dayOf(range.value.earliest, zone.value) : undefined));
const maxDay = computed(() => (range.value?.latest ? dayOf(range.value.latest, zone.value) : undefined));
const currentState = computed(() => (withRange.value ? currentStateParts(withRange.value, zone.value) : []));

const draft = computed(() =>
  withRange.value
    ? evaluateCopiesFromDraft({
        category: withRange.value,
        choice: { mode: mode.value, day: day.value },
        edited: edited.value,
        zone: zone.value,
        copierRunning: response.value?.copier.run_state === "running",
        copierStopped: copierStopped.value,
        isLastOutstanding: store.isLastOutstanding(props.categoryId),
      })
    : null
);

const validationError = computed(() => (mode.value === "date" ? (draft.value?.error ?? null) : null));
const sentInstant = computed(() => (draft.value && !draft.value.unchanged && !draft.value.error ? draft.value.instant : null));
const primaryLabel = computed(() => (draft.value?.finishesMigration ? "Change date and finish the migration" : "Change date"));
const canSubmit = computed(() => !!draft.value && !draft.value.unchanged && !draft.value.error && !submitting.value);
const describedBy = computed(() =>
  [validationError.value ? "copies-from-day-error" : "", "copies-from-day-hint", minDay.value ? "copies-from-earliest-hint" : "", maxDay.value ? "copies-from-latest-hint" : "", sentInstant.value ? "copies-from-instant-hint" : ""]
    .filter(Boolean)
    .join(" ")
);

watch(
  locked,
  (isLocked) => {
    if (isLocked) {
      closeButton.value?.focus();
    }
  },
  { flush: "post" }
);

watch(day, (value) => {
  if (value && mode.value !== "date") {
    mode.value = "date";
  }
});

watch([day, mode], markEdited);

watch(
  () => (range.value ? boundKey(range.value) : null),
  (key) => {
    if (!key || !range.value || key === openedWith.value) {
      return;
    }
    openedWith.value = key;
    changedNotice.value = changedUnderneathText(range.value, zone.value);
    if (!edited.value) {
      mode.value = storedMode(range.value);
      day.value = storedDay(range.value, zone.value) ?? "";
    }
  }
);

function markEdited() {
  if (edited.value || !range.value) {
    return;
  }
  edited.value = mode.value !== storedMode(range.value) || (mode.value === "date" && day.value !== (storedDay(range.value, zone.value) ?? ""));
}

function useEarliest() {
  if (minDay.value) {
    day.value = minDay.value;
  }
}

async function submit() {
  if (!canSubmit.value || !draft.value) {
    return;
  }
  error.value = "";
  const before = category.value;
  const copiesFrom = mode.value === "none" ? null : draft.value.instant;
  const result = await store.changeCopiesFrom(props.categoryId, copiesFrom);
  if (result.ok) {
    if (result.outcome === "changed") {
      useShowToast(TYPE.SUCCESS, "Copy date changed", copiesFromChangedMessage(props.label, copiesFrom, before, category.value, zone.value));
    }
    emit("changed");
    return;
  }
  error.value = result.reason;
  await nextTick();
  if (locked.value) {
    closeButton.value?.focus();
  } else {
    dayInput.value?.focus();
  }
}

onMounted(async () => {
  await nextTick();
  dayInput.value?.focus();
});
</script>

<template>
  <ModalDialog id="change-copies-from" :title="`${label}: change how far back to copy`" :busy="submitting" @close="emit('close')">
    <template #modalBody>
      <div class="change-copies-from">
        <p class="changed-notice" role="status">{{ changedNotice }}</p>
        <template v-if="!locked">
          <p class="current-state">
            <template v-for="(part, index) in currentState" :key="index">
              <time v-if="typeof part !== 'string'" :datetime="part.iso" :title="formatDateTooltip(part.iso)">{{ part.text }}</time>
              <template v-else>{{ part }}</template>
            </template>
          </p>
          <fieldset class="copies-from-form">
            <legend>Copy rows from</legend>
            <div v-if="range?.accepts_no_lower_bound" class="form-check">
              <input id="copies-from-mode-date" class="form-check-input" v-model="mode" type="radio" name="copies-from-mode" value="date" />
              <label class="form-check-label" for="copies-from-mode-date">A date</label>
            </div>
            <div class="date-field" :class="{ indented: range?.accepts_no_lower_bound }">
              <label for="copies-from-day">Date ({{ zoneLabel(zone) }})</label>
              <input
                id="copies-from-day"
                ref="dayInput"
                class="form-control"
                :class="{ 'is-invalid': !!validationError }"
                type="date"
                :min="minDay"
                :max="maxDay"
                v-model="day"
                :aria-invalid="validationError ? 'true' : undefined"
                :aria-describedby="describedBy"
              />
              <p v-if="validationError" id="copies-from-day-error" class="invalid-feedback">{{ validationError }}</p>
              <p id="copies-from-day-hint" class="form-text">Rows from before the start of this day are not copied.</p>
              <p v-if="minDay" id="copies-from-earliest-hint" class="form-text">
                Earliest useful date: {{ formatDay(minDay) }}. Older rows are past this category's retention period.
                <ActionButton variant="link" size="sm" class="use-earliest" @click="useEarliest">Use {{ formatDay(minDay) }}</ActionButton>
              </p>
              <p v-if="maxDay" id="copies-from-latest-hint" class="form-text">Latest date: {{ formatDay(maxDay) }}, when ServiceControl first opened on SQL.</p>
              <p v-if="sentInstant" id="copies-from-instant-hint" class="form-text">
                That is {{ formatDate(sentInstant, { showLocalTime: true, showUtcTime: false }) }} local time, {{ formatDate(sentInstant, { showLocalTime: false, showUtcTime: true }) }} UTC.
                <template v-if="draft?.clamped">Rows from earlier that day are past the retention period, so the copy starts at {{ formatCopiesFrom(sentInstant, zone) }}.</template>
              </p>
            </div>
            <div v-if="range?.accepts_no_lower_bound" class="form-check">
              <input id="copies-from-mode-none" class="form-check-input" v-model="mode" type="radio" name="copies-from-mode" value="none" />
              <label class="form-check-label" for="copies-from-mode-none">No start date: everything RavenDB still holds</label>
            </div>
          </fieldset>
          <h4 id="copies-from-what-happens" class="what-happens-heading">What happens</h4>
        </template>
        <div class="what-happens" aria-live="polite">
          <p v-if="locked">{{ lockSentence(range?.lock_reason ?? null) }}</p>
          <template v-else>
            <p v-for="line in draft?.lines ?? []" :key="line">{{ line }}</p>
          </template>
        </div>
        <div class="dialog-error" role="alert">
          <p v-if="error" class="alert alert-danger">{{ error }}</p>
        </div>
      </div>
    </template>
    <template #modalFooter>
      <ActionButton v-if="locked" id="change-copies-from-close" ref="closeButton" @click="emit('close')">Close</ActionButton>
      <template v-else>
        <ActionButton variant="primary" :disabled="!canSubmit" :loading="submitting" @click="submit">{{ primaryLabel }}</ActionButton>
        <ActionButton :disabled="submitting" @click="emit('close')">Keep current date</ActionButton>
      </template>
    </template>
  </ModalDialog>
</template>

<style scoped>
.change-copies-from {
  text-align: left;
}

.date-field p,
.what-happens p,
.dialog-error p {
  margin: 0;
}

.change-copies-from > * {
  margin: 0 0 0.75rem;
}

.change-copies-from > :last-child {
  margin-bottom: 0;
}

.change-copies-from > :empty {
  margin: 0;
  padding: 0;
  border: 0;
}

.changed-notice {
  padding: 0.5rem 0.75rem;
  border-left: 4px solid var(--sp-blue);
  background: #f3f9fb;
}

.copies-from-form {
  display: grid;
  gap: 0.5rem;
  margin: 0;
  padding: 0;
  border: 0;
  min-width: 0;
}

.copies-from-form legend {
  float: none;
  margin: 0 0 0.25rem;
  font-size: 1rem;
  font-weight: 700;
}

.date-field {
  display: grid;
  gap: 0.375rem;
}

.date-field.indented {
  padding-left: var(--bs-form-check-padding-start, 1.5em);
}

/* Bootstrap's unchecked radio is below the 3:1 non-text contrast that WCAG 2.2 AA requires. */
.form-check-input:not(:checked) {
  border-color: #6c757d;
}

.form-text {
  font-size: 0.875rem;
}

.use-earliest {
  padding: 0 0.25rem;
  min-height: 24px;
  vertical-align: baseline;
}

.change-copies-from > .what-happens-heading {
  margin: 1rem 0 0.375rem;
  font-size: 1rem;
  font-weight: 700;
}

.what-happens {
  display: grid;
  gap: 0.375rem;
}

.dialog-error .alert {
  margin: 0;
  font-size: inherit;
}
</style>
