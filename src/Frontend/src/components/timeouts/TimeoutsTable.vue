<script setup lang="ts">
import { RouterLink } from "vue-router";
import routeLinks from "@/router/routeLinks";
import AdaptiveTimestamp from "@/components/AdaptiveTimestamp.vue";
import MetadataLabel from "@/components/messages/MetadataLabel.vue";
import type { TimeoutItem } from "@/resources/Timeout";
import { placeholders, sagaName, statusLabelType, statusText, statusTooltip } from "./timeoutFormat";

defineProps<{ items: TimeoutItem[] }>();
</script>

<template>
  <table class="timeouts-table" aria-label="timeout-list">
    <thead>
      <tr>
        <th scope="col">Due</th>
        <th scope="col">Timeout</th>
        <th scope="col">Saga</th>
        <th scope="col">Last change</th>
        <th scope="col">Status</th>
        <th scope="col"><span class="visually-hidden">Actions</span></th>
      </tr>
    </thead>
    <tbody>
      <tr v-for="item in items" :key="item.timeoutId" aria-label="timeout-row">
        <td class="due">
          <AdaptiveTimestamp v-if="item.dueUtc" :date-utc="item.dueUtc" />
          <template v-else>{{ placeholders.date }}</template>
        </td>
        <td>
          <div class="primary">{{ item.timeoutType ?? placeholders.timeoutType }}</div>
          <div class="secondary">{{ item.endpointName }}</div>
        </td>
        <td>
          <div>{{ sagaName(item.sagaType) }}</div>
          <div v-if="item.sagaType" class="secondary mono" :title="item.sagaType">{{ item.sagaType }}</div>
        </td>
        <td><AdaptiveTimestamp :date-utc="item.lastChangedUtc" /></td>
        <td class="status">
          <MetadataLabel :tooltip="statusTooltip[item.status]" :type="statusLabelType[item.status]" :text="statusText[item.status]" />
          <MetadataLabel v-if="item.pendingOperation" tooltip="An operator change is waiting for the endpoint to confirm it" type="info" text="Operation pending" />
        </td>
        <td class="details">
          <RouterLink :to="routeLinks.timeouts.details.link(item.timeoutId)" :aria-label="`Details of ${item.timeoutType ?? placeholders.timeoutType} for ${sagaName(item.sagaType)}`">Details</RouterLink>
        </td>
      </tr>
    </tbody>
  </table>
</template>

<style scoped>
.timeouts-table {
  width: 100%;
  background: var(--sp-surface, #fff);
  border-collapse: collapse;
}

th {
  padding: 12px;
  text-align: left;
  font-size: 12px;
  text-transform: uppercase;
  color: #929e9e;
  border-bottom: 2px solid #ced6d3;
}

td {
  padding: 10px 12px;
  vertical-align: top;
  border-bottom: 1px solid #eee;
}

.primary {
  font-weight: 700;
}

.secondary {
  font-size: 12px;
  color: #6c757d;
}

.mono {
  font-family: monospace;
  overflow-wrap: anywhere;
}

.status {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
}

.details {
  text-align: right;
  white-space: nowrap;
}
</style>
