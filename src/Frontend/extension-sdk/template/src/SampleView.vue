<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import { faRefresh, faEnvelope } from "@fortawesome/free-solid-svg-icons";
import { ActionButton, ColumnHeader, DataView, FilterInput, LoadingSpinner, ModalDialog, NoData, fetchFromServiceControl, toast, useBackend } from "servicepulse-extension-sdk/kit";

interface Endpoint {
  id: string;
  name: string;
  host_display_name: string;
}

const endpoints = ref<Endpoint[]>([]);
const loading = ref(true);
const filter = ref("");
const sort = ref({ property: "name", isAscending: true });
const selected = ref<Endpoint>();

// Notes are stored by the sample backend in ../backend. Without a backend the page works without them.
interface Note {
  endpoint: string;
  text: string;
  author: string;
}

const backend = useBackend();
const hasBackend = ref(false);
const notes = ref<Note[]>([]);
const newNote = ref("");

async function loadNotes() {
  hasBackend.value = await backend.isConfigured();
  if (!hasBackend.value) return;
  try {
    const response = await backend.fetch("notes");
    if (!response.ok) throw new Error(response.statusText);
    notes.value = await response.json();
  } catch {
    toast.error("Notes could not be loaded from the backend");
  }
}

async function addNote(endpoint: string) {
  try {
    const response = await backend.fetch("notes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ endpoint, text: newNote.value }) });
    // ServicePulse already shows a message when a request is forbidden.
    if (response.status === 403) return;
    if (!response.ok) throw new Error(response.statusText);
    newNote.value = "";
    await loadNotes();
  } catch {
    toast.error("The note could not be saved");
  }
}

const rows = computed(() => {
  const direction = sort.value.isAscending ? 1 : -1;
  const key = sort.value.property as keyof Endpoint;
  return endpoints.value.filter((e) => e.name.toLowerCase().includes(filter.value.toLowerCase())).sort((a, b) => direction * a[key].localeCompare(b[key]));
});

async function refresh() {
  loading.value = true;
  try {
    const response = await fetchFromServiceControl("endpoints");
    if (!response.ok) throw new Error(response.statusText);
    endpoints.value = await response.json();
  } catch {
    toast.error("Endpoints could not be loaded");
  } finally {
    loading.value = false;
  }
}

onMounted(() => Promise.all([refresh(), loadNotes()]));
</script>

<template>
  <div class="row">
    <div class="col-sm-12">
      <h1>Sample extension</h1>
    </div>
  </div>

  <div class="toolbar">
    <FilterInput v-model="filter" />
    <ActionButton :icon="faRefresh" :loading="loading" @click="refresh">Refresh</ActionButton>
    <ActionButton variant="primary" :icon="faEnvelope" @click="toast.success('Hello from the extension')">Show toast</ActionButton>
  </div>

  <LoadingSpinner v-if="loading" />
  <NoData v-else-if="rows.length === 0" message="No endpoints" />
  <DataView v-else :data="rows" :items-per-page="10">
    <template #data="{ pageData }">
      <div role="table" aria-label="endpoints">
        <div role="row" class="row grid-header">
          <ColumnHeader class="col-6" name="name" label="Endpoint" sortable v-model="sort" default-ascending />
          <ColumnHeader class="col-4" name="host_display_name" label="Host" sortable v-model="sort" />
        </div>
        <div v-for="endpoint in pageData" :key="endpoint.id" role="row" class="row grid-row">
          <div role="cell" class="col-6">{{ endpoint.name }}</div>
          <div role="cell" class="col-4">{{ endpoint.host_display_name }}</div>
          <div role="cell" class="col-2"><ActionButton variant="link" size="sm" @click="selected = endpoint">Details</ActionButton></div>
        </div>
      </div>
    </template>
  </DataView>

  <ModalDialog v-if="selected" id="sample-details" :title="selected.name" @close="selected = undefined">
    <template #modalBody>
      <p>Host: {{ selected.host_display_name }}</p>
      <template v-if="hasBackend">
        <p v-for="(note, index) in notes.filter((n) => n.endpoint === selected?.name)" :key="index">{{ note.text }} ({{ note.author }})</p>
        <input v-model="newNote" class="form-control" aria-label="New note" placeholder="Add a note" />
      </template>
    </template>
    <template #modalFooter="{ close }">
      <ActionButton @click="close">Close</ActionButton>
      <ActionButton v-if="hasBackend" variant="primary" :disabled="!newNote" @click="addNote(selected.name)">Save note</ActionButton>
    </template>
  </ModalDialog>
</template>

<style scoped>
.toolbar {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem;
  margin-bottom: 1rem;
}

.grid-header,
.grid-row {
  padding: 0.5rem 0;
  align-items: center;
}

.grid-row {
  background: #fff;
  border-top: 1px solid #eee;
}
</style>
