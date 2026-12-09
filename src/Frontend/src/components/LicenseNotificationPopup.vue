<script setup lang="ts">
import { computed } from "vue";
import { LicenseStatus, upgradeProtectionUnsupportedMessage } from "@/resources/LicenseInfo";
import ToastAction from "@/components/toast/ToastAction.vue";

const props = defineProps<{
  type: "warning" | "error";
  licenseStatus: LicenseStatus;
  isMassTransitConnector: boolean;
  configurationRootLink: string;
  licenseExtensionUrl?: string;
}>();

const heading = computed(() => {
  switch (props.licenseStatus) {
    case LicenseStatus.ValidWithExpiringTrial:
      return props.isMassTransitConnector ? "Early Access license expiring" : "Non-production development license expiring";
    case LicenseStatus.ValidWithExpiringSubscription:
      return "Platform license expires soon";
    default:
      return "";
  }
});
</script>

<template>
  <div>
    <span v-if="props.type === 'error'">
      {{ props.licenseStatus === LicenseStatus.InvalidDueToUpgradeProtectionNoLongerBeingSupported ? upgradeProtectionUnsupportedMessage : "Your license has expired." }}
      Please contact Particular Software support at: <a href="https://particular.net/support">https://particular.net/support</a>
    </span>
    <div v-else>
      <strong>{{ heading }}</strong>
      <div v-if="props.licenseStatus === LicenseStatus.ValidWithExpiringTrial">
        Your {{ props.isMassTransitConnector ? "Early Access" : "non-production development" }} license will expire soon. To continue using the Particular Service Platform you'll need to extend your license.
      </div>
      <div v-else-if="props.licenseStatus === LicenseStatus.ValidWithExpiringSubscription">Once the license expires you'll no longer be able to continue using the Particular Service Platform.</div>
      <ToastAction v-if="props.licenseStatus === LicenseStatus.ValidWithExpiringTrial" :href="props.licenseExtensionUrl" primary>Extend your license</ToastAction>
      <ToastAction :href="props.configurationRootLink" :primary="props.licenseStatus !== LicenseStatus.ValidWithExpiringTrial">View license details</ToastAction>
    </div>
  </div>
</template>
