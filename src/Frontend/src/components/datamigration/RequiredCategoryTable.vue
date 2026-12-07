<script setup lang="ts">
import { computed, ref } from "vue";
import StateBadge from "@/components/StateBadge.vue";
import AdaptiveTimestamp from "@/components/AdaptiveTimestamp.vue";
import FAIcon from "@/components/FAIcon.vue";
import { faChevronDown } from "@fortawesome/free-solid-svg-icons";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { categoryBadge } from "@/components/datamigration/migrationText";

const store = useDataMigrationStore();

const rows = computed(() => store.requiredCategories);
const expanded = ref(rows.value.some((category) => category.operator_state !== "done"));
const summary = computed(() => {
  const total = rows.value.length;
  const done = rows.value.filter((category) => category.operator_state === "done").length;
  if (done === total) {
    return `${total} ${total === 1 ? "category" : "categories"}, all Done`;
  }

  const abandoned = rows.value.filter((category) => category.operator_state === "abandoned").length;
  const failed = rows.value.filter((category) => category.operator_state === "failed").length;
  return [`${done} of ${total} Done`, abandoned ? `${abandoned} Abandoned` : "", failed ? `${failed} Failed` : ""].filter(Boolean).join(", ");
});
</script>

<template>
  <section class="required-categories" aria-labelledby="offline-copy-heading">
    <h2 id="offline-copy-heading" class="section-heading">
      <button type="button" class="section-toggle" :aria-expanded="expanded" aria-controls="offline-copy-details" @click="expanded = !expanded">
        <span>Offline copy</span>
        <span class="section-summary">{{ summary }}</span>
        <FAIcon class="toggle-chevron" :class="{ expanded }" :icon="faChevronDown" />
      </button>
    </h2>
    <div v-show="expanded" id="offline-copy-details">
      <p class="section-lede">Categories copied before ServiceControl first opened on SQL.</p>
      <div class="table-wrap">
        <table>
          <thead>
            <tr>
              <th scope="col">Category</th>
              <th scope="col">State</th>
              <th scope="col" class="number">Copied</th>
              <th scope="col" class="number">Skipped</th>
              <th scope="col" class="number">Already present</th>
              <th scope="col">Settled</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="category in rows" :key="category.category_id">
              <th scope="row">{{ store.labelFor(category.category_id) }}</th>
              <td><StateBadge v-bind="categoryBadge(category)" /></td>
              <td class="number">{{ category.copied_count.toLocaleString() }}</td>
              <td class="number">{{ category.skipped_count.toLocaleString() }}</td>
              <td class="number">{{ category.already_present_count.toLocaleString() }}</td>
              <td>
                <AdaptiveTimestamp v-if="category.settled_at" :date-utc="category.settled_at" part="absolute" />
              </td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  </section>
</template>

<style scoped>
.section-heading {
  margin: 0 0 0.75rem;
  font-size: 1.25rem;
}

.section-toggle {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: baseline;
  gap: 0.25rem 0.75rem;
  min-height: 24px;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 700;
  text-align: left;
  cursor: pointer;
}

.section-toggle:focus-visible {
  outline: 2px solid var(--sp-blue);
  outline-offset: 2px;
}

.section-summary {
  color: #4c5b5c;
  font-size: 0.9375rem;
  font-weight: 400;
}

.toggle-chevron {
  align-self: center;
  font-size: 12px;
}

.toggle-chevron.expanded {
  transform: rotate(180deg);
}

.section-lede {
  margin: 0 0 0.75rem;
  color: #4c5b5c;
}

.table-wrap {
  overflow-x: auto;
  background: #fff;
  border: 1px solid #dfe7e8;
  border-radius: 8px;
}

table {
  width: 100%;
  min-width: 640px;
  border-collapse: collapse;
}

thead th {
  padding: 12px 16px;
  border-bottom: 1px solid #e6ecec;
  background: #f9fbfb;
  color: #5f6e6f;
  font-size: 12px;
  letter-spacing: 0.04em;
  text-align: left;
  text-transform: uppercase;
}

tbody th,
tbody td {
  padding: 10px 16px;
  border-bottom: 1px solid #e6ecec;
  vertical-align: middle;
}

tbody th {
  color: #243435;
  font-weight: 700;
  text-align: left;
}

tbody tr:last-child th,
tbody tr:last-child td {
  border-bottom: none;
}

.number {
  text-align: right;
  font-variant-numeric: tabular-nums;
}

thead th.number {
  text-align: right;
}

@media (prefers-reduced-motion: no-preference) {
  .toggle-chevron {
    transition: transform 0.15s ease;
  }
}
</style>
