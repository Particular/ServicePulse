<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import { LicenseStatus } from "@/resources/LicenseInfo";
import routeLinks from "@/router/routeLinks";
import { useRouter } from "vue-router";
import { useConfigurationStore } from "@/stores/ConfigurationStore";
import { storeToRefs } from "pinia";
import { useLicenseStore } from "@/stores/LicenseStore";
import LicenseNotificationPopup from "@/components/LicenseNotificationPopup.vue";
import ToastNotification from "@/components/toast/ToastNotification.vue";

const router = useRouter();
const licenseStore = useLicenseStore();
const license = licenseStore.license;

const configurationStore = useConfigurationStore();
const { configuration } = storeToRefs(configurationStore);

const configurationRootLink = computed(() => router.resolve(routeLinks.configuration.root).href);

const toastType = computed(() => {
  switch (license.license_status) {
    case LicenseStatus.ValidWithExpiringTrial:
    case LicenseStatus.ValidWithExpiringSubscription:
      return "warning";
    case LicenseStatus.InvalidDueToExpiredTrial:
    case LicenseStatus.InvalidDueToExpiredSubscription:
    case LicenseStatus.InvalidDueToUpgradeProtectionNoLongerBeingSupported:
      return "error";
    default:
      return undefined;
  }
});

const open = ref(false);

watch(
  () => license.license_status,
  () => {
    open.value = toastType.value !== undefined;
  }
);

onMounted(async () => {
  await licenseStore.refresh();
});
</script>
<template>
  <ToastNotification v-if="toastType" v-model:open="open" :type="toastType" persistent>
    <LicenseNotificationPopup
      :type="toastType"
      :license-status="license.license_status"
      :is-mass-transit-connector="!!configuration?.mass_transit_connector"
      :configuration-root-link="configurationRootLink"
      :license-extension-url="license.license_extension_url"
    />
  </ToastNotification>
</template>
