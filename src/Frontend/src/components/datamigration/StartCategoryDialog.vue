<script setup lang="ts">
import { computed, nextTick, onMounted, ref, useTemplateRef, watch } from "vue";
import { storeToRefs } from "pinia";
import ModalDialog from "@/components/ModalDialog.vue";
import ActionButton from "@/components/ActionButton.vue";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useTimestampZone } from "@/composables/timestampZone";
import { dayOf, instantToSend, validateDay, zoneLabel } from "@/components/datamigration/copiesFrom";
import { formatCopiesFrom, formatDay } from "@/composables/migrationDateFormat";
import { useDateFormatter } from "@/composables/dateFormatter";

const props = defineProps<{
  categoryId: string;
  label: string;
}>();

const emit = defineEmits<{ close: []; started: [] }>();

const store = useDataMigrationStore();
const { response } = storeToRefs(store);
const { zone } = useTimestampZone();
const { formatDate } = useDateFormatter();

const category = computed(() => response.value?.categories.find((row) => row.category_id === props.categoryId));
const range = computed(() => category.value?.copy_range ?? null);
const earliest = computed(() => range.value?.earliest ?? null);
const locked = computed(() => !category.value?.available_actions.includes("start"));
const minDay = computed(() => (earliest.value ? dayOf(earliest.value, zone.value) : undefined));
const maxDay = computed(() => (range.value?.latest ? dayOf(range.value.latest, zone.value) : undefined));

const closeButton = useTemplateRef<InstanceType<typeof ActionButton>>("closeButton");
const dayInput = useTemplateRef<HTMLInputElement>("dayInput");
const day = ref(minDay.value ?? "");
const error = ref("");
const submitting = computed(() => store.isInFlight("start", props.categoryId));

const validationError = computed(() => (day.value || earliest.value ? validateDay(day.value, minDay.value ?? null, maxDay.value ?? null) : null));
const picked = computed(() => (day.value && !validationError.value ? instantToSend(day.value, zone.value, earliest.value) : null));
const isEarliest = computed(() => !!picked.value && !!earliest.value && Date.parse(picked.value.instant) === Date.parse(earliest.value));
const canSubmit = computed(() => !locked.value && !validationError.value && !submitting.value);
const describedBy = computed(() =>
  [
    validationError.value ? "start-copies-from-day-error" : "",
    "start-copies-from-day-hint",
    minDay.value ? "start-copies-from-earliest-hint" : "",
    maxDay.value ? "start-copies-from-latest-hint" : "",
    picked.value ? "start-copies-from-instant-hint" : "",
  ]
    .filter(Boolean)
    .join(" ")
);

const lines = computed(() => {
  if (validationError.value) {
    return [];
  }

  const result: string[] = [];
  if (!picked.value) {
    result.push(`${props.label} copies everything RavenDB holds, starting with the newest records.`);
  } else if (isEarliest.value) {
    result.push(`${props.label} copies every record from ${formatCopiesFrom(picked.value.instant, zone.value)}, one retention period ago, starting with the newest records. That is everything RavenDB holds within the retention period.`);
  } else {
    result.push(`${props.label} copies records from ${formatCopiesFrom(picked.value.instant, zone.value)} to the newest, starting with the newest records. Older records are not copied.`);
  }
  result.push("You can move the date in either direction until the whole background copy is finished.");
  if (response.value?.copier.run_state === "running") {
    result.push("The running copy stops and starts again to apply the start.");
  }
  return result;
});

watch(
  locked,
  (isLocked) => {
    if (isLocked) {
      closeButton.value?.focus();
    }
  },
  { flush: "post" }
);

function useEarliest() {
  if (minDay.value) {
    day.value = minDay.value;
  }
}

function focusEntry() {
  if (locked.value) {
    closeButton.value?.focus();
  } else {
    dayInput.value?.focus();
  }
}

async function submit() {
  if (!canSubmit.value) {
    return;
  }
  error.value = "";
  const result = await store.startFrom(props.categoryId, picked.value && !isEarliest.value ? picked.value.instant : null);
  if (result.ok) {
    emit("started");
    return;
  }
  error.value = result.reason ?? "";
  await nextTick();
  focusEntry();
}

onMounted(async () => {
  await nextTick();
  focusEntry();
});
</script>

<template>
  <ModalDialog id="start-migration-category" :title="`${label}: start copying`" :busy="submitting" @close="emit('close')">
    <template #modalBody>
      <div class="start-category">
        <template v-if="!locked">
          <p>Pick the day to copy from. Records from before it are not copied.</p>
          <div class="date-field">
            <label for="start-copies-from-day">Copy records from ({{ zoneLabel(zone) }})</label>
            <input
              id="start-copies-from-day"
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
            <p v-if="validationError" id="start-copies-from-day-error" class="invalid-feedback">{{ validationError }}</p>
            <p id="start-copies-from-day-hint" class="form-text">Records from before the start of this day are not copied.</p>
            <p v-if="minDay" id="start-copies-from-earliest-hint" class="form-text">
              Earliest date: {{ formatDay(minDay) }}, one retention period ago. SQL deletes older records soon after they are copied.
              <ActionButton v-if="day !== minDay" variant="link" size="sm" class="use-earliest" @click="useEarliest">Use {{ formatDay(minDay) }}</ActionButton>
            </p>
            <p v-if="maxDay" id="start-copies-from-latest-hint" class="form-text">Latest date: {{ formatDay(maxDay) }}, when ServiceControl first opened on SQL.</p>
            <p v-if="picked" id="start-copies-from-instant-hint" class="form-text">
              That is {{ formatDate(picked.instant, { showLocalTime: true, showUtcTime: false }) }} local time, {{ formatDate(picked.instant, { showLocalTime: false, showUtcTime: true }) }} UTC.
              <template v-if="picked.clamped">Records from earlier that day are past the retention period, so the copy starts at {{ formatCopiesFrom(picked.instant, zone) }}.</template>
            </p>
          </div>
          <h4 class="what-happens-heading">What happens</h4>
        </template>
        <div class="what-happens" aria-live="polite">
          <p v-if="locked">{{ label }} can no longer be started. The page shows its current state.</p>
          <template v-else>
            <p v-for="line in lines" :key="line">{{ line }}</p>
          </template>
        </div>
        <div class="dialog-error" role="alert">
          <p v-if="error" class="alert alert-danger">{{ error }}</p>
        </div>
      </div>
    </template>
    <template #modalFooter>
      <ActionButton v-if="locked" id="start-migration-category-close" ref="closeButton" @click="emit('close')">Close</ActionButton>
      <template v-else>
        <ActionButton variant="primary" :disabled="!canSubmit" :loading="submitting" @click="submit">Start copying</ActionButton>
        <ActionButton :disabled="submitting" @click="emit('close')">Don't start</ActionButton>
      </template>
    </template>
  </ModalDialog>
</template>

<style scoped>
.start-category {
  text-align: left;
}

.date-field p,
.what-happens p,
.dialog-error p {
  margin: 0;
}

.start-category > * {
  margin: 0 0 0.75rem;
}

.start-category > :last-child {
  margin-bottom: 0;
}

.start-category > :empty {
  margin: 0;
  padding: 0;
  border: 0;
}

.date-field {
  display: grid;
  gap: 0.375rem;
}

.date-field label {
  font-weight: 700;
}

.form-text {
  font-size: 0.875rem;
}

.use-earliest {
  padding: 0 0.25rem;
  min-height: 24px;
  vertical-align: baseline;
}

.start-category > .what-happens-heading {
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
