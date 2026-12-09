<script setup lang="ts">
import { RouterLink } from "vue-router";
import { computed, useId } from "vue";
import routeLinks from "@/router/routeLinks";
import FAIcon from "@/components/FAIcon.vue";
import { faFileLines } from "@fortawesome/free-solid-svg-icons";
import { useLicenseDetailsStore } from "@/stores/LicenseDetailsStore";
import { storeToRefs } from "pinia";
import MenuItemWarning from "@/components/MenuItemWarning.vue";
import { WarningLevel } from "@/components/WarningLevel";

const licenseDetailsStore = useLicenseDetailsStore();
const { endpoints, validId, error: licenseDetailsError } = storeToRefs(licenseDetailsStore);

const issue = computed<{ level: WarningLevel; state: string }>(() => {
  if (licenseDetailsError.value) {
    return { level: WarningLevel.Danger, state: "Action required. The endpoint metadata could not be loaded." };
  }
  if (!validId.value) {
    return { level: WarningLevel.Danger, state: "Action required. The endpoint metadata file does not match the current license." };
  }
  if (endpoints.value.some((endpoint) => !endpoint.matchesLicensedSize)) {
    return { level: WarningLevel.Warning, state: "Attention needed. One or more endpoints do not match their licensed size." };
  }
  return { level: WarningLevel.None, state: "No issues detected." };
});

const stateId = useId();
</script>

<template>
  <RouterLink :aria-describedby="stateId" :to="routeLinks.throughput.root">
    <FAIcon :icon="faFileLines" />
    <span class="side-bar-label">Usage</span>
    <MenuItemWarning :description-id="stateId" :level="issue.level" label="Usage" :state="issue.state" />
  </RouterLink>
</template>
