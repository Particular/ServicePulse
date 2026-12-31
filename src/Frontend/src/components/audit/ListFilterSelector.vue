<script setup lang="ts">
import FilterInput from "@/components/FilterInput.vue";
import { computed, onMounted, ref, useTemplateRef } from "vue";
import { Dropdown } from "bootstrap";
import { useEventListener } from "@vueuse/core";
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

const filteredItems = computed(() => (filter.value ? props.items.filter((item) => item.toLowerCase().includes(filter.value.toLowerCase())) : props.items));

const bootstrapDropDown = useTemplateRef<HTMLElement>("bootstrapDropDown");
const toggleButton = useTemplateRef<HTMLButtonElement>("toggleButton");
const itemsContainer = useTemplateRef<HTMLElement>("itemsContainer");
const filterInput = useTemplateRef<{ focus: () => void }>("filterInput");

function setFilter(item: string, isSelected: boolean) {
  selected.value = isSelected && props.canClear ? "" : item;
  toggleButton.value?.focus();
}

// Bootstrap moves focus between dropdown items with the arrow keys, but ignores arrow keys in an input
function onFilterKeydown(event: KeyboardEvent) {
  if (event.key === "ArrowDown") {
    event.preventDefault();
    (itemsContainer.value?.firstElementChild as HTMLElement | null)?.focus();
  } else if (event.key === "Enter" && !event.isComposing && filteredItems.value.length === 1 && toggleButton.value) {
    event.preventDefault();
    setFilter(filteredItems.value[0], false);
    Dropdown.getOrCreateInstance(toggleButton.value).hide();
  }
}

// Bootstrap handles dropdown keys in a capturing listener on document and stops the event there, so only a capturing listener on window sees it first
useEventListener(
  window,
  "keydown",
  (event: KeyboardEvent) => {
    if (event.key === "ArrowUp" && props.showFilter && event.target === itemsContainer.value?.firstElementChild) {
      event.preventDefault();
      event.stopPropagation();
      filterInput.value?.focus();
    }
  },
  { capture: true }
);

onMounted(() => {
  bootstrapDropDown.value?.addEventListener("shown.bs.dropdown", () => {
    filterInput.value?.focus();
  });
});
</script>

<template>
  <div ref="bootstrapDropDown" class="dropdown">
    <button ref="toggleButton" type="button" aria-label="open dropdown menu" class="btn btn-dropdown dropdown-toggle sp-btn-menu" data-bs-toggle="dropdown" aria-haspopup="true" aria-expanded="false" :disabled="props.disabled">
      <span class="wrap-text">{{ selected || defaultEmptyText }}</span>
    </button>
    <div class="dropdown-menu wrapper">
      <div class="instructions">{{ instructions }}</div>
      <div v-if="showFilter" class="filter-input" @keydown="onFilterKeydown">
        <FilterInput ref="filterInput" v-model="filter" :debounce="0" :placeholder="`Filter ${itemName}s`" />
      </div>
      <div ref="itemsContainer" class="items-container">
        <button v-if="showClear && selected" type="button" class="dropdown-item item-container" @click="setFilter('', true)">
          <FAIcon class="side-icon" :icon="faTimes" />
          <span class="clear"> Clear selected {{ itemName }}</span>
        </button>
        <button v-for="item in filteredItems" :key="item" type="button" class="dropdown-item item-container" @click="setFilter(item, item === selected)">
          <FAIcon v-if="item === selected" class="side-icon" :icon="faCheck" />
          <span class="item" :class="{ selected: item === selected }">{{ item }}</span>
        </button>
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
  --bs-dropdown-link-active-bg: var(--bs-dropdown-link-hover-bg);
  --bs-dropdown-link-active-color: var(--bs-dropdown-link-hover-color);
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
  white-space: normal;
  max-width: 100%;
  width: max-content;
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
