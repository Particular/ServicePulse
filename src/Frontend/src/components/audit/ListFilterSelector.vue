<script setup lang="ts">
import FilterInput from "@/components/FilterInput.vue";
import { computed, onMounted, ref, useTemplateRef, watch } from "vue";
import { Dropdown } from "bootstrap";
import FAIcon from "@/components/FAIcon.vue";
import { faCheck, faTimes } from "@fortawesome/free-solid-svg-icons";

const selected = defineModel<string>({ required: true });
const props = withDefaults(
  defineProps<{
    items: string[];
    instructions?: string;
    itemName: string;
    defaultEmptyText?: string;
    canClear?: boolean;
    showClear: boolean;
    showFilter: boolean;
    disabled?: boolean;
  }>(),
  { canClear: true }
);
const filter = ref("");
const highlightedIndex = ref(-1);

const filteredItems = computed(() => {
  if (filter.value !== "" && filter.value != null) {
    return props.items.filter((item) => item.toLowerCase().includes(filter.value.toLowerCase()));
  }
  return props.items;
});

// Synchronous, so a highlight set right after the filter changes is not reset on the next flush
watch([filter, () => props.items], () => (highlightedIndex.value = -1), { flush: "sync" });

watch(highlightedIndex, (index) => {
  itemsContainer.value?.querySelectorAll<HTMLElement>(".selectable-item")[index]?.scrollIntoView?.({ block: "nearest" });
});

function setFilter(item: string, isSelected: boolean) {
  selected.value = isSelected && props.canClear ? "" : item;
}

function selectItem(item: string) {
  selected.value = item;
  const toggle = bootstrapDropDown.value?.querySelector<HTMLElement>('[data-bs-toggle="dropdown"]');
  if (toggle) {
    Dropdown.getOrCreateInstance(toggle)?.hide();
    toggle.focus();
  }
}

function onKeydown(event: KeyboardEvent) {
  if (event.isComposing) {
    return;
  }

  // FilterInput updates its model 600 ms after typing stops, so use the text typed so far
  if (event.target instanceof HTMLInputElement) {
    filter.value = event.target.value;
  }

  const count = filteredItems.value.length;

  if (event.key === "ArrowDown" || event.key === "ArrowUp") {
    event.preventDefault();
    if (count === 0) {
      return;
    }
    highlightedIndex.value = event.key === "ArrowDown" ? Math.min(highlightedIndex.value + 1, count - 1) : Math.max(highlightedIndex.value - 1, 0);
    return;
  }

  if (event.key === "Enter") {
    const item = highlightedIndex.value >= 0 ? filteredItems.value[highlightedIndex.value] : count === 1 ? filteredItems.value[0] : undefined;
    if (item === undefined) {
      return;
    }
    event.preventDefault();
    selectItem(item);
  }
}

const bootstrapDropDown = useTemplateRef<HTMLElement | null>("bootstrapDropDown");
const itemsContainer = useTemplateRef<HTMLElement | null>("itemsContainer");
const filterInput = useTemplateRef<{ focus: () => void } | null>("filterInput");
onMounted(() => {
  bootstrapDropDown.value?.addEventListener("shown.bs.dropdown", () => {
    filterInput.value?.focus();
  });
});
</script>

<template>
  <div ref="bootstrapDropDown" class="dropdown">
    <button type="button" aria-label="open dropdown menu" class="btn btn-dropdown dropdown-toggle sp-btn-menu" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false" :disabled="props.disabled">
      <span class="wrap-text">{{ selected || defaultEmptyText }}</span>
    </button>
    <div class="dropdown-menu wrapper">
      <div class="instructions">{{ instructions }}</div>
      <div v-if="showFilter" class="filter-input" @keydown="onKeydown">
        <FilterInput ref="filterInput" v-model="filter" :placeholder="`Filter ${itemName}s`" />
      </div>
      <div ref="itemsContainer" class="items-container">
        <div class="item-container" v-if="showClear && selected" @click.prevent="() => setFilter('', true)">
          <FAIcon class="side-icon" :icon="faTimes" />
          <span class="clear"> Clear selected {{ itemName }}</span>
        </div>
        <div class="item-container selectable-item" :class="{ highlighted: index === highlightedIndex }" v-for="(item, index) in filteredItems" :key="item" @click.prevent="() => setFilter(item, item === selected)">
          <FAIcon v-if="item === selected" class="side-icon" :icon="faCheck" />
          <span class="item" :class="{ selected: item === selected }">{{ item }}</span>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wrap-text {
  max-width: 18em;
  word-wrap: break-word;
}
.wrapper {
  padding: 0.5rem;
  min-width: 12.5rem;
}
.instructions {
  font-weight: bold;
  margin-bottom: 0.5rem;
}
.items-container {
  max-height: 18rem;
  max-width: 25rem;
  overflow-y: auto;
}
.item {
  font-size: 0.875rem;
  padding-left: 1.25rem;
  font-weight: 400;
  color: #262626;
  text-decoration: none;
  width: 100%;
  display: flex;
  overflow-wrap: anywhere;
}
.item-container {
  padding: 0.25rem 0;
  display: flex;
  place-items: center;
  cursor: pointer;
  max-width: 100%;
  width: max-content;
}

.item-container:hover {
  background-color: #f5f5f5;
}

.item-container.highlighted {
  background-color: #e4e4e4;
}

.filter-input {
  margin-bottom: 0.5rem;
}

.clear {
  color: #262626;
  font-weight: 400;
  margin-left: 0.375rem;
}

.selected {
  padding-left: 0.375rem;
}

.dropdown .btn {
  padding-left: 0.5rem;
}

.side-icon {
  color: var(--reduced-emphasis);
}
</style>
