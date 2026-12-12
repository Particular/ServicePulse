<script setup lang="ts">
import { RouterLink } from "vue-router";
import { computed, useId } from "vue";
import MenuItemWarning from "@/components/MenuItemWarning.vue";
import { LicenseWarningLevel } from "@/composables/LicenseStatus";
import { WarningLevel } from "@/components/WarningLevel";
import routeLinks from "@/router/routeLinks";
import { storeToRefs } from "pinia";
import FAIcon from "@/components/FAIcon.vue";
import { faGear } from "@fortawesome/free-solid-svg-icons";
import useThroughputStoreAutoRefresh from "@/composables/useThroughputStoreAutoRefresh";
import useConnectionsAndStatsAutoRefresh from "@/composables/useConnectionsAndStatsAutoRefresh";
import { useLicenseStore } from "@/stores/LicenseStore";

const { store } = useThroughputStoreAutoRefresh();
const { hasErrors } = storeToRefs(store);

const { store: connectionStore } = useConnectionsAndStatsAutoRefresh();
const { displayConnectionsWarning } = storeToRefs(connectionStore);
const { licenseStatus } = storeToRefs(useLicenseStore());

const issue = computed<{ level: WarningLevel; state: string }>(() => {
  if (licenseStatus.value.warningLevel === LicenseWarningLevel.Danger) {
    return { level: WarningLevel.Danger, state: "Action required. The license is no longer valid." };
  }
  if (displayConnectionsWarning.value) {
    return { level: WarningLevel.Danger, state: "Action required. ServicePulse cannot connect to a ServiceControl instance." };
  }
  if (hasErrors.value) {
    return { level: WarningLevel.Danger, state: "Action required. A usage data connection test failed." };
  }
  if (licenseStatus.value.warningLevel === LicenseWarningLevel.Warning) {
    return { level: WarningLevel.Warning, state: "Attention needed. The license expires soon." };
  }
  return { level: WarningLevel.None, state: "No issues detected." };
});

const stateId = useId();
</script>

<template>
  <RouterLink :aria-describedby="stateId" :to="routeLinks.configuration.root" exact>
    <FAIcon :icon="faGear" />
    <span class="side-bar-label">Configuration</span>
    <MenuItemWarning :description-id="stateId" :level="issue.level" label="Configuration" :state="issue.state" />
  </RouterLink>
</template>
