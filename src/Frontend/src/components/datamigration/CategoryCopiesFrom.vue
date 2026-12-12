<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef, watch } from "vue";
import { TYPE } from "vue-toastification";
import ActionButton from "@/components/ActionButton.vue";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useShowToast } from "@/composables/toast";
import { useTimestampZone } from "@/composables/timestampZone";
import { useDateFormatter } from "@/composables/dateFormatter";
import { boundKey, copiesFromParts, dayOf, evaluateCopiesFromDraft, lockSentence, lockStatedElsewhere, progressParts, rangeArrow, readersSentence, storedDay, storedMode, zoneLabel, type CopiesFromMode } from "@/components/datamigration/copiesFrom";
import type { NormalizedMigrationCategory, NormalizedMigrationCopyRange } from "@/resources/DataMigration";

const props = withDefaults(
  defineProps<{
    category: NormalizedMigrationCategory & { copy_range: NormalizedMigrationCopyRange };
    label: string;
    changeAllowed: boolean;
    headingId: string;
    showProgress?: boolean;
  }>(),
  { showProgress: true }
);

const store = useDataMigrationStore();
const { zone } = useTimestampZone();
const { formatDateTooltip } = useDateFormatter();
const emit = defineEmits<{ focusHeading: [] }>();
const changeButton = useTemplateRef<InstanceType<typeof ActionButton>>("changeButton");
const dayInput = useTemplateRef<HTMLInputElement>("dayInput");
const noLimitInput = useTemplateRef<HTMLInputElement>("noLimitInput");
const editing = ref(false);
const day = ref("");
const mode = ref<CopiesFromMode>("date");
const refusal = ref("");

const range = computed(() => props.category.copy_range);
const buttonId = computed(() => `${props.headingId}-change-date`);
const hintId = computed(() => `${props.headingId}-date-hint`);
const copiesFrom = computed(() => (props.category.operator_state === "abandoned" && !props.category.started_at ? ["Nothing: abandoned before it started"] : copiesFromParts(range.value, zone.value)));
const progress = computed(() => (!props.showProgress ? null : progressParts(props.category, zone.value)));
const canChange = computed(() => range.value.changeable && props.changeAllowed);
const sentence = computed(() => {
  if (!range.value.changeable) {
    return lockStatedElsewhere(range.value.lock_reason) ? null : lockSentence(range.value.lock_reason);
  }
  return props.changeAllowed ? null : readersSentence;
});
const minDay = computed(() => (range.value.earliest ? dayOf(range.value.earliest, zone.value) : undefined));
const maxDay = computed(() => (range.value.latest ? dayOf(range.value.latest, zone.value) : undefined));
const startDay = computed(() => storedDay(range.value, zone.value) ?? minDay.value ?? "");
const noLimit = computed({
  get: () => mode.value === "none",
  set: (value: boolean) => (mode.value = value ? "none" : "date"),
});
const submitting = computed(() => store.isInFlight("copiesFrom", props.category.category_id));
const draft = computed(() =>
  editing.value
    ? evaluateCopiesFromDraft({
        category: props.category,
        choice: { mode: mode.value, day: day.value },
        edited: mode.value !== storedMode(range.value) || (mode.value === "date" && day.value !== startDay.value),
        zone: zone.value,
        isLastOutstanding: store.isLastOutstanding(props.category.category_id),
      })
    : null
);
const dateError = computed(() => (mode.value === "date" ? (draft.value?.error ?? null) : null));
const hint = computed(() => refusal.value || dateError.value || "");
const canSave = computed(() => !!draft.value && !draft.value.unchanged && !dateError.value && !submitting.value);
const saveLabel = computed(() => (draft.value?.finishesMigration ? "Save and finish the migration" : "Save"));

watch(
  () => boundKey(range.value),
  () => {
    if (editing.value && day.value === "") {
      day.value = startDay.value;
    }
  }
);

watch([day, mode], () => (refusal.value = ""));

watch(canChange, async (allowed) => {
  if (!allowed && editing.value) {
    editing.value = false;
    await nextTick();
    emit("focusHeading");
  }
});

async function startEditing() {
  day.value = startDay.value;
  mode.value = storedMode(range.value);
  refusal.value = "";
  editing.value = true;
  await nextTick();
  focusEditor();
}

async function stopEditing() {
  editing.value = false;
  await nextTick();
  if (canChange.value) {
    changeButton.value?.focus();
  } else {
    emit("focusHeading");
  }
}

function focusEditor() {
  (noLimit.value ? noLimitInput.value : dayInput.value)?.focus();
}

async function save() {
  if (!canSave.value || !draft.value) {
    return;
  }
  const copiesFrom = mode.value === "none" ? null : draft.value.instant;
  const result = await store.changeCopiesFrom(props.category.category_id, copiesFrom);
  if (result.ok) {
    await stopEditing();
    return;
  }
  if (!canChange.value) {
    useShowToast(TYPE.ERROR, "Could not change the date", result.reason);
    return;
  }
  refusal.value = result.reason;
  await nextTick();
  focusEditor();
}
</script>

<template>
  <div v-if="editing || copiesFrom.length > 0 || progress || sentence" class="copies-from-section">
    <dl class="copies-from">
      <div v-if="editing || copiesFrom.length > 0" class="copies-from-row">
        <dt>Date range</dt>
        <dd :class="{ editing }" @keydown.esc="editing && stopEditing()">
          <template v-if="editing">
            <span class="copies-from-field">
              <input
                ref="dayInput"
                v-model="day"
                class="form-control form-control-sm copies-from-input"
                :class="{ 'is-invalid': !!refusal || !!dateError }"
                type="date"
                :min="minDay"
                :max="maxDay"
                :disabled="submitting || noLimit"
                :aria-label="`Start date for ${label} (${zoneLabel(zone)})`"
                :aria-invalid="refusal || dateError ? 'true' : undefined"
                :aria-describedby="hint ? hintId : undefined"
                @keydown.enter.prevent="save"
              />
            </span>
            <label v-if="range.accepts_no_lower_bound" class="copies-from-no-limit">
              <input ref="noLimitInput" v-model="noLimit" class="form-check-input" type="checkbox" :disabled="submitting" :aria-describedby="hint ? hintId : undefined" />
              <span>All data</span>
            </label>
            <ActionButton size="sm" variant="primary" :loading="submitting" :disabled="!canSave" @click="save">{{ saveLabel }}</ActionButton>
            <ActionButton size="sm" :disabled="submitting" @click="stopEditing">Cancel</ActionButton>
          </template>
          <template v-else>
            <span class="copies-from-value">
              <template v-for="(part, index) in copiesFrom" :key="index">
                <time v-if="typeof part !== 'string'" :datetime="part.iso" :title="formatDateTooltip(part.iso)">{{ part.text }}</time>
                <template v-else-if="part === rangeArrow"
                  ><span aria-hidden="true">{{ rangeArrow }}</span
                  ><span class="visually-hidden"> to </span></template
                >
                <template v-else>{{ part }}</template>
              </template>
            </span>
            <ActionButton v-if="canChange" :id="buttonId" ref="changeButton" size="sm" :aria-label="`Change date for ${label}`" @click="startEditing">Change</ActionButton>
          </template>
        </dd>
      </div>
      <div v-if="progress" class="copies-from-row">
        <dt>Progress</dt>
        <dd>
          <span>
            <template v-for="(part, index) in progress" :key="index">
              <time v-if="typeof part !== 'string'" :datetime="part.iso" :title="formatDateTooltip(part.iso)">{{ part.text }}</time>
              <template v-else>{{ part }}</template>
            </template>
          </span>
        </dd>
      </div>
    </dl>
    <p v-if="editing && hint" :id="hintId" class="copies-from-hint" aria-live="polite">{{ hint }}</p>
    <p v-if="sentence" class="copies-from-note">{{ sentence }}</p>
  </div>
</template>

<style scoped>
.copies-from {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 0.375rem 0.75rem;
  margin: 0;
}

.copies-from-row {
  display: grid;
  grid-column: 1 / -1;
  grid-template-columns: subgrid;
  align-items: baseline;
}

.copies-from dt {
  color: #4c5b5c;
  font-weight: 700;
}

.copies-from dd {
  display: flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.5rem 0.75rem;
  margin: 0;
  color: #243435;
}

.copies-from-value {
  min-width: 0;
}

.copies-from-note {
  margin: 0.5rem 0 0;
  color: #617071;
}

.copies-from-field {
  flex: none;
  width: 11.5rem;
}

.copies-from dd.editing {
  align-items: center;
}

.copies-from-no-limit {
  display: inline-flex;
  align-items: center;
  gap: 0.375rem;
  margin: 0;
  font-weight: 400;
}

.copies-from-no-limit .form-check-input {
  margin: 0;
}

.copies-from-hint {
  margin: 0.5rem 0 0;
  color: var(--bs-danger);
}

@media (max-width: 600px) {
  .copies-from {
    grid-template-columns: 1fr;
  }

  .copies-from-row {
    row-gap: 0.125rem;
  }
}
</style>
