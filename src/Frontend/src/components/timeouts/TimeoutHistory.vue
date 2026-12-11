<script setup lang="ts">
import AdaptiveTimestamp from "@/components/AdaptiveTimestamp.vue";
import type { TimeoutHistoryEntry } from "@/resources/Timeout";
import { describeRejection } from "@/stores/TimeoutDetailsStore";

defineProps<{ entries: TimeoutHistoryEntry[] }>();

const titles: Record<string, string> = {
  timeoutrequested: "Requested",
  timeoutrescheduled: "Rescheduled",
  timeoutcanceled: "Canceled",
  timeouttriggered: "Triggered",
  timeoutchangerejected: "Change rejected",
  sagacompleted: "Saga completed",
};

function title(eventType: string) {
  const name = eventType.substring(eventType.lastIndexOf(".") + 1);
  return titles[name.toLowerCase()] ?? name;
}
</script>

<template>
  <section aria-label="timeout-history">
    <h2>History</h2>
    <p v-if="entries.length === 0" class="note" role="note">No history is recorded for this timeout.</p>
    <ol v-else class="history">
      <li v-for="(entry, index) in entries" :key="`${entry.version}-${entry.eventType}-${index}`" aria-label="history-entry">
        <div class="title">
          {{ title(entry.eventType) }} <span class="version">version {{ entry.version }}</span>
        </div>
        <div class="when">
          <AdaptiveTimestamp :date-utc="entry.sentUtc" />
          <template v-if="entry.dueUtc">, due <AdaptiveTimestamp :date-utc="entry.dueUtc" /></template>
        </div>
        <div v-if="entry.reason" class="reason">{{ describeRejection(entry.reason) }}</div>
        <div v-if="entry.operationId" class="operation">
          Operator change <code>{{ entry.operationId }}</code>
        </div>
      </li>
    </ol>
  </section>
</template>

<style scoped>
h2 {
  font-size: 18px;
}

.history {
  list-style: none;
  padding: 0;
  margin: 0;
}

.history li {
  position: relative;
  padding: 0 0 14px 20px;
  border-left: 2px solid #ced6d3;
  margin-left: 6px;
}

.history li::before {
  content: "";
  position: absolute;
  left: -6px;
  top: 4px;
  width: 10px;
  height: 10px;
  border-radius: 50%;
  background: var(--sp-blue);
}

.title {
  font-weight: 700;
}

.version,
.operation {
  font-weight: 400;
  font-size: 12px;
  color: #6c757d;
}

.when {
  font-size: 13px;
  color: #4d5555;
}

.reason {
  font-size: 13px;
}

.note {
  color: #4d5555;
}
</style>
