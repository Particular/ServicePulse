<script setup lang="ts">
import { computed } from "vue";
import CodeEditor from "@/components/CodeEditor.vue";
import type { TimeoutPayload } from "@/resources/Timeout";
import { describePayload } from "./timeoutPayload";

const props = defineProps<{ payload?: TimeoutPayload | null }>();
const view = computed(() => describePayload(props.payload));
const text = computed(() => (view.value.kind === "text" ? view.value.text : ""));
</script>

<template>
  <section class="payload" aria-label="timeout-payload">
    <h2>Payload</h2>
    <p v-if="view.kind === 'none'" class="note" role="note">The endpoint did not report a payload for this timeout.</p>
    <div v-else-if="view.kind === 'unsupported'" class="note" role="note" aria-label="payload-unsupported">
      <p>
        <strong>The payload cannot be shown.</strong>
        <template v-if="view.reason === 'contentType'">
          Its content type is <code>{{ view.contentType }}</code>, and ServicePulse shows only JSON and XML payloads.</template
        >
        <template v-else>
          The bytes are not valid text for <code>{{ view.contentType }}</code>.</template
        >
      </p>
      <p>You can still reschedule or cancel the timeout. A reschedule keeps the stored payload unchanged.</p>
    </div>
    <CodeEditor v-else :model-value="text" :language="view.language" :read-only="true" :show-gutter="false" aria-label="Timeout payload" />
  </section>
</template>

<style scoped>
.payload h2 {
  font-size: 18px;
}

.note {
  color: #4d5555;
}
</style>
