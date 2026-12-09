<script setup lang="ts">
import ConfirmDialog from "@/components/ConfirmDialog.vue";
import ActionButton from "@/components/ActionButton.vue";
import { useMessageStore } from "@/stores/MessageStore";
import { computed, ref } from "vue";
import { toast } from "@/composables/toast";
import { storeToRefs } from "pinia";
import { FailedMessageStatus } from "@/resources/FailedMessage";
import { faUndo } from "@fortawesome/free-solid-svg-icons";

const store = useMessageStore();
const { state, canRestore } = storeToRefs(store);
const isConfirmDialogVisible = ref(false);

const isVisible = computed(() => canRestore.value && state.value.data.failure_status.archived);

const handleConfirm = async () => {
  isConfirmDialogVisible.value = false;

  const message = `Restoring the message ${state.value.data.id} ...`;
  await store.restoreMessage();
  toast.info(message);

  await store.pollForNextUpdate(FailedMessageStatus.Unresolved);
};
</script>

<template>
  <template v-if="isVisible">
    <ActionButton :icon="faUndo" @click="isConfirmDialogVisible = true">Restore</ActionButton>
    <Teleport to="#modalDisplay">
      <ConfirmDialog
        v-if="isConfirmDialogVisible"
        @cancel="isConfirmDialogVisible = false"
        @confirm="handleConfirm"
        heading="Are you sure you want to restore this message?"
        body="The restored message will be moved back to the list of failed messages."
      />
    </Teleport>
  </template>
</template>
