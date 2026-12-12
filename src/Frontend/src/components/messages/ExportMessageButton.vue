<script setup lang="ts">
import ActionButton from "@/components/ActionButton.vue";
import { useMessageStore } from "@/stores/MessageStore";
import { downloadFileFromString } from "@/composables/fileDownloadCreator";
import { toast } from "@/composables/toast";
import { ref } from "vue";
import { faDownload } from "@fortawesome/free-solid-svg-icons";

const store = useMessageStore();
const executing = ref(false);

async function exportMessage() {
  executing.value = true;
  const exportedString = await store.exportMessage();
  downloadFileFromString(exportedString, "text/txt", "message.txt");
  toast.info("Message export completed.");
  executing.value = false;
}
</script>

<template>
  <ActionButton :icon="faDownload" :loading="executing" @click="exportMessage">Export message</ActionButton>
</template>
