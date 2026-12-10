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
import ToastAction from "@/components/toast/ToastAction.vue";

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
// Keeps the last status that had a notification, so a closing toast does not render with a status it has no content for.
const shown = ref<{ type: "warning" | "error"; status: LicenseStatus }>();

watch(
  () => license.license_status,
  (status) => {
    if (toastType.value) shown.value = { type: toastType.value, status };
    open.value = toastType.value !== undefined;
  }
);

onMounted(async () => {
  await licenseStore.refresh();
});
</script>
<template>
  <ToastNotification v-if="shown" v-model:open="open" :type="shown.type" persistent>
    <LicenseNotificationPopup :type="shown.type" :license-status="shown.status" :is-mass-transit-connector="!!configuration?.mass_transit_connector" />
    <template #actions>
      <template v-if="shown.type === 'warning'">
        <ToastAction v-if="shown.status === LicenseStatus.ValidWithExpiringTrial" :href="license.license_extension_url" primary>Extend your license</ToastAction>
        <ToastAction :href="configurationRootLink" :primary="shown.status !== LicenseStatus.ValidWithExpiringTrial">View license details</ToastAction>
      </template>
    </template>
  </ToastNotification>
</template>
