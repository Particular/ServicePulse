<script setup lang="ts">
import { computed, nextTick, ref, useTemplateRef } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import InlineConfirm from "@/components/InlineConfirm.vue";
import PermissionGate from "@/components/PermissionGate.vue";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { categoryLabel } from "@/resources/DataMigration";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatInstant } from "@/components/datamigration/copiesFrom";
import { joinNames } from "@/components/datamigration/migrationText";

const store = useDataMigrationStore();
const { zone } = useTimestampZone();
const props = defineProps<{ onCancelled?: () => void }>();
const confirming = ref(false);
const cancelButton = useTemplateRef<InstanceType<typeof ActionButton>>("cancelButton");

const status = computed(() => store.response);
const openedOnSqlText = computed(() => (status.value?.host_opened_at ? `ServiceControl opened on SQL on ${formatInstant(status.value.host_opened_at, zone.value)}: from here the migration can only finish or be cancelled.` : ""));
const outstandingNames = computed(() => joinNames(store.outstanding.map((category) => categoryLabel(category.category_id))));

async function backOut() {
  confirming.value = false;
  await nextTick();
  cancelButton.value?.focus();
}

async function confirmCancel() {
  const succeeded = await store.cancel();
  if (!succeeded) {
    await backOut();
    return;
  }
  confirming.value = false;
  props.onCancelled?.();
}
</script>

<template>
  <section class="cancel-section" :aria-labelledby="confirming ? undefined : 'cancel-migration-heading'">
    <InlineConfirm v-if="confirming" heading="Cancel the data migration?" :heading-level="2" confirm-label="Yes, cancel the migration" cancel-label="Keep migrating" :loading="store.isInFlight('cancel')" @confirm="confirmCancel" @cancel="backOut">
      <p>Cancel keeps ServiceControl on SQL. It does not move the instance back to RavenDB. The categories still outstanding ({{ outstandingNames }}) are abandoned, which is final.</p>
      <p>The activity feed will not show events from before the migration.</p>
    </InlineConfirm>
    <div v-else class="cancel-resting">
      <div class="cancel-text">
        <h2 id="cancel-migration-heading">Cancel the migration</h2>
        <p v-if="openedOnSqlText">{{ openedOnSqlText }}</p>
        <p>Cancel abandons every category that is still outstanding.</p>
      </div>
      <PermissionGate :allowed="store.canCancel" reason="You don't have permission to cancel the migration.">
        <ActionButton id="migration-cancel" ref="cancelButton" variant="danger" :disabled="!store.canCancel" :loading="store.isInFlight('cancel')" @click="confirming = true">Cancel migration</ActionButton>
      </PermissionGate>
    </div>
  </section>
</template>

<style scoped>
.cancel-section {
  padding-top: 1.25rem;
  border-top: 1px solid #dfe7e8;
}

.cancel-resting {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 2rem;
}

.cancel-text {
  flex: 1 1 28rem;
  min-width: 0;
}

.cancel-text h2 {
  margin: 0 0 0.25rem;
  font-size: 1rem;
  font-weight: 700;
}

.cancel-text p {
  margin: 0;
  color: #4c5b5c;
}
</style>
