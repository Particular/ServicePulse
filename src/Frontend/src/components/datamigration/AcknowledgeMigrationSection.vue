<script setup lang="ts">
import { nextTick, ref, useTemplateRef } from "vue";
import ActionButton from "@/components/ActionButton.vue";
import InlineConfirm from "@/components/InlineConfirm.vue";
import PermissionGate from "@/components/PermissionGate.vue";
import { storeToRefs } from "pinia";
import { TYPE } from "vue-toastification";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useShowToast } from "@/composables/toast";
import { showActionFailure } from "@/components/datamigration/migrationToasts";

const store = useDataMigrationStore();
const { canAcknowledge } = storeToRefs(store);
const confirming = ref(false);
const acknowledgeButton = useTemplateRef<InstanceType<typeof ActionButton>>("acknowledgeButton");

async function backOut() {
  confirming.value = false;
  await nextTick();
  acknowledgeButton.value?.focus();
}

async function confirmAcknowledge() {
  const result = await store.acknowledge();
  if (!result.ok) {
    showActionFailure("Could not mark the migration complete", result);
    await backOut();
    return;
  }
  useShowToast(TYPE.SUCCESS, "Migration marked complete", "The Data migration page and its nav item are removed.");
  confirming.value = false;
}
</script>

<template>
  <div class="acknowledge-section">
    <InlineConfirm
      v-if="confirming"
      heading="Mark the migration complete?"
      :heading-level="3"
      tone="neutral"
      confirm-label="Yes, mark it complete"
      cancel-label="Not yet"
      :loading="store.isInFlight('acknowledge')"
      @confirm="confirmAcknowledge"
      @cancel="backOut"
    >
      <p>The Data migration page and its nav item will no longer be available.</p>
    </InlineConfirm>
    <div v-else class="acknowledge-resting">
      <p class="acknowledge-text">Once you have checked the result, mark the migration complete. That removes the Data migration page and its nav item.</p>
      <PermissionGate :allowed="canAcknowledge" reason="You don't have permission to mark the migration complete.">
        <ActionButton id="migration-acknowledge" ref="acknowledgeButton" variant="primary" :disabled="!canAcknowledge" :loading="store.isInFlight('acknowledge')" @click="confirming = true">Mark migration complete</ActionButton>
      </PermissionGate>
    </div>
  </div>
</template>

<style scoped>
.acknowledge-section {
  margin-top: 0.25rem;
  padding-top: 0.75rem;
  border-top: 1px solid #e6ecec;
}

.acknowledge-resting {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 2rem;
}

.acknowledge-text {
  flex: 1 1 28rem;
  min-width: 0;
  margin: 0;
  color: #354243;
}
</style>
