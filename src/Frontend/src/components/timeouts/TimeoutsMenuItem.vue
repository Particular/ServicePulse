<script setup lang="ts">
import { RouterLink } from "vue-router";
import routeLinks from "@/router/routeLinks";
import { storeToRefs } from "pinia";
import FAIcon from "@/components/FAIcon.vue";
import { faHourglassHalf } from "@fortawesome/free-solid-svg-icons";
import useTimeoutsStoreAutoRefresh from "@/composables/useTimeoutsStoreAutoRefresh";

const { store } = useTimeoutsStoreAutoRefresh();
const { overdueCount } = storeToRefs(store);
</script>

<template>
  <RouterLink :to="routeLinks.timeouts.root">
    <FAIcon :icon="faHourglassHalf" />
    <span class="side-bar-label">Timeouts</span>
    <span v-if="overdueCount > 0" class="badge badge-important" :aria-label="`${overdueCount} overdue timeouts`">{{ overdueCount }}</span>
  </RouterLink>
</template>
