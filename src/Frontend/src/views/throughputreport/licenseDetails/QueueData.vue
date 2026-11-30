<script setup lang="ts">
import DataView from "@/components/DataView.vue";
import InlineThroughputGraph from "../queues/InlineThroughputGraph.vue";
import QueueName from "./QueueName.vue";
import type { Queue } from "@/resources/LicenseDetails";
import useIsLicenseDetailAmendmentSupported from "./isLicenseDetailAmendmentSupported.ts";
import { computed } from "vue";
import OnOffSwitch from "@/components/OnOffSwitch.vue";

const isLicenseDetailAmendmentSupported = useIsLicenseDetailAmendmentSupported();

const props = defineProps<{ queues: Queue[]; currentLocation?: string; excludeThroughput?: Queue[] }>();
const emit = defineEmits<{ excludeThroughputChanged: [queue: Queue, exclude: boolean] }>();

const showInclude = computed(() => !!props.excludeThroughput);
const includeThroughputQueues = computed(() => (showInclude.value ? props.queues.filter((queue) => !(props.excludeThroughput ?? []).some((et) => queue.matches(et))) : props.queues));
function changeExcludeThroughput(queue: Queue) {
  const exclude = includeThroughputQueues.value.includes(queue);
  emit("excludeThroughputChanged", queue, exclude);
}
</script>

<template>
  <DataView v-if="queues" :data="queues" :items-per-page="100">
    <template #data="{ pageData }">
      <table class="table">
        <thead>
          <tr>
            <th class="queue-name">Queue Name</th>
            <th v-if="showInclude">Include Throughput</th>
            <th class="text-end">Throughput</th>
            <th v-if="isLicenseDetailAmendmentSupported && $slots.actions"></th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="queue in pageData" :key="`${queue.nameHash}`">
            <td class="queue-name">
              <QueueName :queue="queue" :amended="queue.originalLocation != currentLocation" />
            </td>
            <td v-if="showInclude" class="exclude-throughput">
              <div>
                <OnOffSwitch :id="`${queue.nameHash}##${queue.scopeHash}`" :value="includeThroughputQueues.includes(queue)" @toggle="() => changeExcludeThroughput(queue)" />
              </div>
            </td>
            <td class="text-end">
              <div class="throughput">
                <InlineThroughputGraph class="position-right" v-if="queue.details?.monthly_throughput?.length" :data="queue.details.monthly_throughput" />
                {{ queue.details?.average_monthly_throughput?.toLocaleString() }}
              </div>
            </td>
            <td v-if="isLicenseDetailAmendmentSupported && $slots.actions" class="actions">
              <slot name="actions" :queue="queue" />
            </td>
          </tr>
        </tbody>
      </table>
    </template>
  </DataView>
</template>

<style scoped>
.table {
  width: 100%;
}

.table thead tr th {
  background-color: transparent;
}

td:not(.queue-name),
th:not(.queue-name) {
  width: 0;
}

td {
  padding-top: 0.1rem;
  padding-bottom: 0.1rem;
  vertical-align: middle;
}

.throughput {
  display: flex;
  justify-content: space-between;
}

.actions {
  background: linear-gradient(to right, transparent 0%, var(--reduced-emphasis) 1em, var(--reduced-emphasis) calc(100% - 1em), transparent 100%);
}
</style>
