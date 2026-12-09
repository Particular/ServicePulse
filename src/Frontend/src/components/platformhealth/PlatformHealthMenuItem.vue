<script setup lang="ts">
import { RouterLink } from "vue-router";
import { computed, useId } from "vue";
import { faServer } from "@fortawesome/free-solid-svg-icons";
import FAIcon from "@/components/FAIcon.vue";
import MenuItemWarning from "@/components/MenuItemWarning.vue";
import routeLinks from "@/router/routeLinks";
import { WarningLevel } from "@/components/WarningLevel";
import usePlatformHealthStoreAutoRefresh from "@/composables/usePlatformHealthStoreAutoRefresh";

const { store } = usePlatformHealthStoreAutoRefresh();

const warningLevel = computed(() => {
  if (store.severity === "danger") {
    return WarningLevel.Danger;
  }

  if (store.severity === "warning") {
    return WarningLevel.Warning;
  }

  if (store.outdatedOnly) {
    return WarningLevel.Info;
  }

  return WarningLevel.None;
});

const state = computed(() => {
  if (store.severity === "danger") {
    return "Action required. One or more platform instances are unavailable.";
  }

  if (store.severity === "warning") {
    return "Attention needed. One or more platform instances are degraded.";
  }

  if (store.outdatedOnly) {
    return "Update available. One or more platform instances are out of date.";
  }

  return "No issues detected.";
});

const stateId = useId();
</script>

<template>
  <RouterLink :aria-describedby="stateId" :to="routeLinks.platformHealth">
    <FAIcon :icon="faServer" />
    <span class="side-bar-label">Platform health</span>
    <MenuItemWarning :description-id="stateId" :level="warningLevel" label="Platform health" :state="state" />
  </RouterLink>
</template>
