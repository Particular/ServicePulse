<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { RouterLink } from "vue-router";
import "bootstrap";
import routeLinks from "@/router/routeLinks";
import { toast } from "@/composables/toast";
import ToastNotification from "@/components/toast/ToastNotification.vue";
import useConnectionsAndStatsAutoRefresh from "@/composables/useConnectionsAndStatsAutoRefresh";
import useEnvironmentAndVersionsAutoRefresh from "@/composables/useEnvironmentAndVersionsAutoRefresh";
import serviceControlClient from "@/components/serviceControlClient";
import monitoringClient from "./monitoring/monitoringClient";

const { store: connectionStore } = useConnectionsAndStatsAutoRefresh();
const connectionState = connectionStore.connectionState;
const monitoringConnectionState = connectionStore.monitoringConnectionState;
const { store: environmentStore } = useEnvironmentAndVersionsAutoRefresh();
const environment = environmentStore.environment;
const primaryConnectionFailure = computed(() => connectionState.unableToConnect);
const monitoringConnectionFailure = computed(() => monitoringConnectionState.unableToConnect);
const primaryFailureOpen = ref(false);
const monitoringFailureOpen = ref(false);

watch(primaryConnectionFailure, (newValue, oldValue) => {
  //NOTE to eliminate success msg showing everytime the screen is refreshed
  if (newValue !== oldValue && !(oldValue === null && newValue === false)) {
    primaryFailureOpen.value = !!newValue;
    if (!newValue) {
      toast.success(`Connection to ServiceControl was successful at ${serviceControlClient.url}.`);
    }
  }
});

watch(monitoringConnectionFailure, (newValue, oldValue) => {
  // Only watch the state change if monitoring is enabled
  if (monitoringClient.isMonitoringDisabled) {
    return;
  }

  //NOTE to eliminate success msg showing everytime the screen is refreshed
  if (newValue !== oldValue && !(oldValue === null && newValue === false)) {
    monitoringFailureOpen.value = !!newValue;
    if (!newValue) {
      toast.success(`Connection to ServiceControl Monitoring service was successful at ${monitoringClient.url}.`);
    }
  }
});

watch(
  () => environment.is_compatible_with_sc,
  (newValue) => {
    if (newValue === false) {
      toast.error(`You are using Service Control version ${environment.sc_version}. Please, upgrade to version ${environment.minimum_supported_sc_version} or higher to unlock new functionality in ServicePulse.`);
    }
  }
);
</script>
<template>
  <ToastNotification v-model:open="primaryFailureOpen" type="error">
    Could not connect to ServiceControl at {{ serviceControlClient.url }}.
    <RouterLink class="btn btn-sm toast-action" :to="routeLinks.configuration.connections.link">View connection settings</RouterLink>
  </ToastNotification>
  <ToastNotification v-model:open="monitoringFailureOpen" type="error">
    Could not connect to the ServiceControl Monitoring service at {{ monitoringClient.url }}.
    <RouterLink class="btn btn-sm toast-action" :to="routeLinks.configuration.connections.link">View connection settings</RouterLink>
  </ToastNotification>
</template>
