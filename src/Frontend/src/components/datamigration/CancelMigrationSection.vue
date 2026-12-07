<script setup lang="ts">
import { computed, nextTick, ref } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import ConfirmDialog from "@/components/ConfirmDialog.vue";
import PermissionGate from "@/components/PermissionGate.vue";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useTimestampZone } from "@/composables/timestampZone";
import { formatInstant } from "@/components/datamigration/copiesFrom";
import { joinNames } from "@/components/datamigration/migrationText";

const store = useDataMigrationStore();
const { zone } = useTimestampZone();
const showCancelDialog = ref(false);

const status = computed(() => store.response);
const openedOnSqlText = computed(() => (status.value?.host_opened_at ? `ServiceControl opened on SQL on ${formatInstant(status.value.host_opened_at, zone.value)}: from here the migration can only finish or be cancelled.` : ""));
const outstandingNames = computed(() => joinNames(store.outstanding.map((category) => store.labelFor(category.category_id))));

async function confirmCancel() {
  showCancelDialog.value = false;
  const succeeded = await store.cancel();
  await nextTick();
  const button = document.getElementById("migration-cancel");
  if (!succeeded && button instanceof HTMLButtonElement && !button.disabled) {
    button.focus();
    return;
  }
  document.getElementById("migration-phase")?.focus();
}
</script>

<template>
  <section class="cancel-section" aria-labelledby="cancel-migration-heading">
    <div class="cancel-text">
      <h2 id="cancel-migration-heading">Cancel the migration</h2>
      <p v-if="openedOnSqlText">{{ openedOnSqlText }}</p>
      <p>Cancel abandons every category that is still outstanding.</p>
    </div>
    <PermissionGate :allowed="store.canCancel" reason="You don't have permission to cancel the migration.">
      <ActionButton id="migration-cancel" variant="danger" :disabled="!store.canCancel" :loading="store.isInFlight('cancel')" @click="showCancelDialog = true">Cancel migration</ActionButton>
    </PermissionGate>

    <Teleport to="#modalDisplay">
      <ConfirmDialog
        v-if="showCancelDialog"
        heading="Cancel the data migration?"
        :body="`Cancel keeps ServiceControl on SQL. It does not move the instance back to RavenDB. The categories still outstanding (${outstandingNames}) are abandoned, which is final.`"
        second-paragraph="The activity feed will not show events from before the migration."
        @confirm="confirmCancel"
        @cancel="showCancelDialog = false"
      />
    </Teleport>
  </section>
</template>

<style scoped>
.cancel-section {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 2rem;
  padding-top: 1.25rem;
  border-top: 1px solid #dfe7e8;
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
