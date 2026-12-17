<script setup lang="ts">
import { computed, onUnmounted, watch } from "vue";
import { RouterLink, useRoute, useRouter } from "vue-router";
import { storeToRefs } from "pinia";
import routeLinks from "@/router/routeLinks";
import ServiceControlAvailable from "@/components/ServiceControlAvailable.vue";
import LicenseNotExpired from "@/components/LicenseNotExpired.vue";
import LoadingSpinner from "@/components/LoadingSpinner.vue";
import NoData from "@/components/NoData.vue";
import AdaptiveTimestamp from "@/components/AdaptiveTimestamp.vue";
import MetadataLabel from "@/components/messages/MetadataLabel.vue";
import FAIcon from "@/components/FAIcon.vue";
import CopyToClipboard from "@/components/CopyToClipboard.vue";
import { faChevronLeft } from "@fortawesome/free-solid-svg-icons";
import TimeoutPayload from "@/components/timeouts/TimeoutPayload.vue";
import TimeoutHistory from "@/components/timeouts/TimeoutHistory.vue";
import TimeoutActions from "@/components/timeouts/TimeoutActions.vue";
import { placeholders, sagaName, statusLabelType, statusText, statusTooltip } from "@/components/timeouts/timeoutFormat";
import { useTimeoutDetailsStore } from "@/stores/TimeoutDetailsStore";
import { useTimeoutsStore } from "@/stores/TimeoutsStore";

const route = useRoute();
const router = useRouter();
const store = useTimeoutDetailsStore();
const { details, history, loading, notFound, failedToLoad, notice, operationPending } = storeToRefs(store);
const timeoutsStore = useTimeoutsStore();
const { protocolSupported } = storeToRefs(timeoutsStore);

const timeoutId = computed(() => route.params.timeoutId as string);

void timeoutsStore.ensureProtocol();
watch(timeoutId, (id) => void store.load(id), { immediate: true });
onUnmounted(() => store.reset());

function onForgotten() {
  void router.push({ path: routeLinks.timeouts.root });
}
</script>

<template>
  <ServiceControlAvailable>
    <LicenseNotExpired>
      <div class="container">
        <div class="row">
          <div class="col-sm-12 padded">
            <RouterLink :to="routeLinks.timeouts.root"><FAIcon :icon="faChevronLeft" size="sm" /> Timeouts</RouterLink>
          </div>
        </div>

        <NoData v-if="protocolSupported === false" message="Saga timeout management is not available" role="note" aria-label="timeouts-unavailable" />
        <LoadingSpinner v-else-if="loading" />

        <template v-else>
          <div v-if="notice" class="notice" :class="`notice-${notice.kind}`" :role="notice.kind === 'error' ? 'alert' : 'status'" aria-label="timeout-notice">
            <strong>{{ notice.title }}.</strong> {{ notice.message }}
          </div>

          <NoData v-if="notFound" message="Timeout not found" role="note" aria-label="timeout-not-found">
            <p>The timeout is not known to ServiceControl. It may have fired, been canceled or been forgotten.</p>
          </NoData>
          <NoData v-else-if="failedToLoad && !details" message="Could not load the timeout" role="note" aria-label="timeout-load-failed">
            <p>ServiceControl did not return the timeout. Check the ServiceControl logs, then reload the page.</p>
          </NoData>

          <template v-else-if="details">
            <div class="row">
              <div class="col-sm-12">
                <h1 class="title">
                  {{ details.timeoutType ?? placeholders.timeoutType }}
                  <MetadataLabel :tooltip="statusTooltip[details.status]" :type="statusLabelType[details.status]" :text="statusText[details.status]" />
                  <MetadataLabel v-if="operationPending" tooltip="A change is waiting for the endpoint to confirm it" type="info" text="Operation pending" />
                </h1>
                <div class="crumbs">
                  {{ details.endpointName }} / {{ sagaName(details.sagaType) }}<template v-if="details.correlationValue"> / {{ details.correlationValue }}</template>
                </div>
              </div>
            </div>

            <div class="row layout">
              <div class="col-md-8">
                <section class="panel" aria-label="timeout-details">
                  <h2>Details</h2>
                  <dl>
                    <dt>Timeout ID</dt>
                    <dd class="mono">{{ details.timeoutId }} <CopyToClipboard :value="details.timeoutId" /></dd>
                    <dt>Endpoint</dt>
                    <dd>{{ details.endpointName }}</dd>
                    <dt>Saga type</dt>
                    <dd class="mono">{{ details.sagaType ?? placeholders.sagaType }}</dd>
                    <dt>Saga instance ID</dt>
                    <dd class="mono">{{ details.sagaId ?? placeholders.sagaId }}</dd>
                    <template v-if="details.correlationValue">
                      <dt>Correlation value</dt>
                      <dd class="mono">{{ details.correlationValue }}</dd>
                    </template>
                    <dt>Due</dt>
                    <dd>
                      <AdaptiveTimestamp v-if="details.dueUtc" :date-utc="details.dueUtc" />
                      <template v-else>{{ placeholders.date }}</template>
                    </dd>
                    <dt>Requested</dt>
                    <dd>
                      <AdaptiveTimestamp v-if="details.requestedUtc" :date-utc="details.requestedUtc" />
                      <template v-else>{{ placeholders.date }}</template>
                    </dd>
                    <dt>Last change</dt>
                    <dd><AdaptiveTimestamp :date-utc="details.lastChangedUtc" /></dd>
                    <dt>Version</dt>
                    <dd>{{ details.version }}</dd>
                    <template v-if="details.controlQueue">
                      <dt>Control queue</dt>
                      <dd class="mono">{{ details.controlQueue }}</dd>
                    </template>
                    <template v-if="details.endpointProtocol">
                      <dt>Endpoint protocol</dt>
                      <dd class="mono">{{ details.endpointProtocol }}</dd>
                    </template>
                  </dl>
                </section>
                <div class="panel"><TimeoutPayload :payload="details.payload" /></div>
                <div class="panel"><TimeoutHistory :entries="history" /></div>
              </div>
              <div class="col-md-4">
                <div class="panel"><TimeoutActions @forgotten="onForgotten" /></div>
              </div>
            </div>
          </template>
        </template>
      </div>
    </LicenseNotExpired>
  </ServiceControlAvailable>
</template>

<style scoped>
.title {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 8px;
  font-size: 26px;
  margin-bottom: 2px;
}

.crumbs {
  color: #6c757d;
  margin-bottom: 16px;
}

.panel {
  background: #fff;
  padding: 16px 20px;
  margin-bottom: 16px;
}

h2 {
  font-size: 18px;
}

dl {
  display: grid;
  grid-template-columns: max-content 1fr;
  gap: 6px 24px;
  margin: 0;
}

dt {
  font-weight: 400;
  color: #6c757d;
}

dd {
  margin: 0;
  overflow-wrap: anywhere;
}

.mono {
  font-family: monospace;
}

.notice {
  margin: 8px 0 16px;
  padding: 10px 14px;
  border: 1px solid;
  border-left-width: 4px;
  border-radius: 4px;
  background: #fff;
}

.notice-info {
  border-color: #00a3c4;
}

.notice-success {
  border-color: #00a35a;
}

.notice-warning {
  border-color: #c77700;
}

.notice-error {
  border-color: #ce4844;
}
</style>
