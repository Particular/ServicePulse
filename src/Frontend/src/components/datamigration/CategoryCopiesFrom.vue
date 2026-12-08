<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import ChangeCopiesFromDialog from "@/components/datamigration/ChangeCopiesFromDialog.vue";
import { useTimestampZone } from "@/composables/timestampZone";
import { useDateFormatter } from "@/composables/dateFormatter";
import { copiesFromParts, lockSentence, lockStatedElsewhere, progressParts, readersSentence } from "@/components/datamigration/copiesFrom";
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

const { zone } = useTimestampZone();
const { formatDateTooltip } = useDateFormatter();
const emit = defineEmits<{ focusHeading: [] }>();
const showDialog = ref(false);
const changeButton = useTemplateRef<InstanceType<typeof ActionButton>>("changeButton");

const range = computed(() => props.category.copy_range);
const buttonId = computed(() => `${props.headingId}-change-date`);
const copiesFrom = computed(() => (props.category.operator_state === "abandoned" && !props.category.started_at ? ["Nothing: abandoned before it started"] : copiesFromParts(range.value, zone.value)));
const progress = computed(() => (!props.showProgress ? null : progressParts(props.category, zone.value)));
const canChange = computed(() => range.value.changeable && props.changeAllowed);
const sentence = computed(() => {
  if (!range.value.changeable) {
    return lockStatedElsewhere(range.value.lock_reason) ? null : lockSentence(range.value.lock_reason);
  }
  return props.changeAllowed ? null : readersSentence;
});

async function closeDialog() {
  showDialog.value = false;
  await nextTick();
  await nextTick();
  if (!changeButton.value) {
    emit("focusHeading");
  }
}
</script>

<template>
  <div class="copies-from-section">
    <dl class="copies-from">
      <div class="copies-from-row">
        <dt>Copies from</dt>
        <dd>
          <span class="copies-from-value">
            <template v-for="(part, index) in copiesFrom" :key="index">
              <time v-if="typeof part !== 'string'" :datetime="part.iso" :title="formatDateTooltip(part.iso)">{{ part.text }}</time>
              <template v-else>{{ part }}</template>
            </template>
          </span>
          <ActionButton v-if="canChange" ref="changeButton" :id="buttonId" size="sm" :aria-label="`Change date for ${label}`" @click="showDialog = true">Change date</ActionButton>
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
    <p v-if="sentence" class="copies-from-note">{{ sentence }}</p>
    <Teleport to="#modalDisplay">
      <ChangeCopiesFromDialog v-if="showDialog" :category-id="category.category_id" :label="label" @close="closeDialog" @changed="closeDialog" />
    </Teleport>
  </div>
</template>

<style scoped>
.copies-from {
  display: grid;
  gap: 0.375rem;
  margin: 0;
}

.copies-from-row {
  display: grid;
  grid-template-columns: 8rem 1fr;
  gap: 0.75rem;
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

@media (max-width: 600px) {
  .copies-from-row {
    grid-template-columns: 1fr;
    gap: 0.125rem;
  }
}
</style>
