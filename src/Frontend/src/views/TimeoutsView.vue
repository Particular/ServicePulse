<script setup lang="ts">
import { computed, onMounted, onUnmounted, watch } from "vue";
import { RouterLink, useRoute } from "vue-router";
import { storeToRefs } from "pinia";
import routeLinks from "@/router/routeLinks";
import ServiceControlAvailable from "@/components/ServiceControlAvailable.vue";
import LicenseNotExpired from "@/components/LicenseNotExpired.vue";
import FilterInput from "@/components/FilterInput.vue";
import ActionButton from "@/components/ActionButton.vue";
import PaginationStrip from "@/components/PaginationStrip.vue";
import LoadingSpinner from "@/components/LoadingSpinner.vue";
import NoData from "@/components/NoData.vue";
import TimeoutsTable from "@/components/timeouts/TimeoutsTable.vue";
import useFetchWithAutoRefresh from "@/composables/autoRefresh";
import { timeoutsPerPage, useTimeoutsStore } from "@/stores/TimeoutsStore";
import type { TimeoutGroupBy, TimeoutListStatus } from "@/resources/Timeout";

const route = useRoute();
const store = useTimeoutsStore();
const { protocolSupported, status, filters, pageNumber, items, totalCount, loading, failedToLoad, tabCounts, groupBy, endpointGroups, sagaTypeGroups } = storeToRefs(store);

const tabs: { status: TimeoutListStatus; text: string }[] = [
  { status: "pending", text: "Pending" },
  { status: "overdue", text: "Overdue" },
  { status: "failed", text: "Failed" },
  { status: "all", text: "All" },
];

function statusFromRoute(): TimeoutListStatus {
  const value = route.query.status;
  return tabs.some((t) => t.status === value) ? (value as TimeoutListStatus) : "pending";
}

const { start, stop } = useFetchWithAutoRefresh("timeouts-overview", () => store.refreshOverview(), 10000);

onMounted(async () => {
  status.value = statusFromRoute();
  await start();
});
onUnmounted(stop);

watch(
  () => route.query.status,
  () => {
    const next = statusFromRoute();
    if (next !== status.value) void store.setStatus(next);
  }
);

const timeoutType = computed({
  get: () => filters.value.timeoutType,
  set: (value: string) => void store.setFilters({ timeoutType: value }),
});

const groupByOptions: { value: TimeoutGroupBy | "none"; text: string }[] = [
  { value: "none", text: "None" },
  { value: "endpoint", text: "Endpoint" },
  { value: "sagaType", text: "Saga type" },
];

const groups = computed(() => (groupBy.value === "endpoint" ? endpointGroups.value : groupBy.value === "sagaType" ? sagaTypeGroups.value : []));

function selectGroup(name: string) {
  void store.setFilters(groupBy.value === "endpoint" ? { endpoint: name } : { sagaType: name });
}

function onSelect(key: "endpoint" | "sagaType", event: Event) {
  void store.setFilters({ [key]: (event.target as HTMLSelectElement).value });
}

const hasFilters = computed(() => !!(filters.value.endpoint || filters.value.sagaType || filters.value.timeoutType));
const numberFormat = new Intl.NumberFormat();
const tabCount = (s: TimeoutListStatus) => (tabCounts.value[s] === undefined ? "" : ` (${numberFormat.format(tabCounts.value[s]!)})`);
</script>

<template>
  <ServiceControlAvailable>
    <LicenseNotExpired>
      <div class="container">
        <div class="row">
          <div class="col-sm-12 padded"><h1>Timeouts</h1></div>
        </div>

        <NoData v-if="protocolSupported === false" message="Saga timeout management is not available" role="note" aria-label="timeouts-unavailable">
          <p>ServiceControl does not report the saga-timeouts protocol. Endpoints must use a persistence that supports timeout management, and the timeout component must be active in ServiceControl.</p>
        </NoData>
        <LoadingSpinner v-else-if="protocolSupported === undefined" />

        <template v-else>
          <div class="row">
            <div class="col-sm-12">
              <div class="tabs" role="tablist">
                <h5 v-for="tab in tabs" :key="tab.status" :class="{ active: status === tab.status }">
                  <RouterLink role="tab" :aria-selected="status === tab.status" :to="{ path: routeLinks.timeouts.root, query: { status: tab.status } }">{{ tab.text }}{{ tabCount(tab.status) }}</RouterLink>
                </h5>
              </div>
            </div>
          </div>

          <div class="row filters" role="group" aria-label="timeout-filters">
            <label class="filter">
              <span class="filter-label">Endpoint</span>
              <select class="form-select" aria-label="Filter by endpoint" :value="filters.endpoint" @change="onSelect('endpoint', $event)">
                <option value="">All endpoints</option>
                <option v-for="g in endpointGroups" :key="g.name" :value="g.name">{{ g.name }} ({{ g.count }})</option>
              </select>
            </label>
            <label class="filter">
              <span class="filter-label">Saga type</span>
              <select class="form-select" aria-label="Filter by saga type" :value="filters.sagaType" @change="onSelect('sagaType', $event)">
                <option value="">All saga types</option>
                <option v-for="g in sagaTypeGroups" :key="g.name" :value="g.name">{{ g.name }} ({{ g.count }})</option>
              </select>
            </label>
            <div class="filter timeout-type">
              <FilterInput v-model="timeoutType" placeholder="Filter by timeout type..." aria-label="Filter by timeout type" />
            </div>
            <div class="filter group-by" role="group" aria-label="Group by">
              <span class="filter-label">Group by</span>
              <ActionButton
                v-for="option in groupByOptions"
                :key="option.value"
                size="sm"
                :variant="groupBy === option.value ? 'primary' : 'default'"
                :aria-label="`Group by ${option.text}`"
                :aria-pressed="groupBy === option.value"
                @click="groupBy = option.value"
              >
                {{ option.text }}
              </ActionButton>
            </div>
          </div>

          <div v-if="groupBy !== 'none'" class="row">
            <div class="col-sm-12">
              <ul class="groups" aria-label="timeout-groups">
                <li v-for="g in groups" :key="g.name">
                  <button type="button" class="group-link" @click="selectGroup(g.name)">
                    <span class="group-name">{{ g.name }}</span> <span class="group-count">{{ g.count }}</span>
                  </button>
                </li>
                <li v-if="groups.length === 0" class="secondary">No groups</li>
              </ul>
            </div>
          </div>

          <LoadingSpinner v-if="loading" />
          <NoData v-else-if="failedToLoad" message="Could not load timeouts" role="note" aria-label="timeouts-error">
            <p>ServiceControl did not return the timeouts. Check the ServiceControl logs, then try again.</p>
          </NoData>
          <NoData v-else-if="items.length === 0" :message="hasFilters ? 'No timeouts match the filters' : `No ${status === 'all' ? '' : status + ' '}timeouts`" role="note" aria-label="timeouts-empty" />
          <div v-else class="row">
            <div class="col-sm-12">
              <TimeoutsTable :items="items" />
              <div class="results">
                <span aria-label="timeouts-count">Showing {{ items.length }} of {{ numberFormat.format(totalCount) }} timeouts</span>
                <PaginationStrip :model-value="pageNumber" :total-count="totalCount" :items-per-page="timeoutsPerPage" @update:model-value="store.setPage($event)" />
              </div>
            </div>
          </div>
        </template>
      </div>
    </LicenseNotExpired>
  </ServiceControlAvailable>
</template>

<style scoped>
.tabs {
  display: flex;
  align-items: end;
  flex-wrap: wrap;
}

.filters {
  display: flex;
  flex-wrap: wrap;
  align-items: end;
  gap: 12px;
  margin: 16px 0;
}

.filter {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin: 0;
  font-weight: 400;
}

.filter-label {
  font-size: 12px;
  color: #6c757d;
}

.filter .form-select {
  min-width: 14em;
  max-width: 24em;
}

.timeout-type {
  min-width: 16em;
}

.group-by {
  flex-direction: row;
  align-items: center;
  gap: 4px;
  margin-left: auto;
}

.groups {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  list-style: none;
  padding: 0;
  margin: 0 0 16px;
}

.group-link {
  background: #fff;
  border: 1px solid #ced6d3;
  border-radius: 4px;
  padding: 4px 10px;
  cursor: pointer;
}

.group-count {
  font-weight: 700;
  margin-left: 4px;
}

.secondary {
  color: #6c757d;
}

.results {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-top: 12px;
}
</style>
