<script setup lang="ts">
import { computed, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import ActionButton from "@/components/ActionButton.vue";
import ConfirmDialog from "@/components/ConfirmDialog.vue";
import PermissionGate from "@/components/PermissionGate.vue";
import CodeEditor from "@/components/CodeEditor.vue";
import { ApiRoutes } from "@/composables/apiRoutes";
import { useAllowedRoutes } from "@/composables/useAllowedRoutes";
import { useTimeoutDetailsStore, type TimeoutAction } from "@/stores/TimeoutDetailsStore";
import { describePayload, encodeBase64Utf8, isoToUtcInput, isPayloadTextChanged, payloadLanguage, utcInputToIso, validatePayloadText } from "./timeoutPayload";
import { timeoutName } from "./timeoutFormat";

const emit = defineEmits<{ forgotten: [] }>();

const store = useTimeoutDetailsStore();
const { details, submitting, operationPending, unsupportedActions } = storeToRefs(store);
const { canCall, ready } = useAllowedRoutes();

const routes = { reschedule: ApiRoutes.rescheduleTimeout, trigger: ApiRoutes.triggerTimeout, cancel: ApiRoutes.cancelTimeout, forget: ApiRoutes.forgetTimeout } as const;

// The first reason that applies is shown beside the buttons and as the tooltip. An empty string means the action is allowed.
function denial(action: TimeoutAction): string {
  if (!ready.value) return "Checking your permissions.";
  if (!canCall(routes[action])) return "You need the timeouts:manage permission to change timeouts.";
  // Forget only edits ServiceControl's records, so it does not depend on the endpoint.
  if (action !== "forget") {
    if (details.value && !details.value.canManage) return details.value.cannotManageReason ?? "ServiceControl reports that this timeout cannot be managed.";
    if (unsupportedActions.value.includes(action)) return "The endpoint's saga timeouts protocol version does not support this action. Upgrade the endpoint.";
    if (operationPending.value) return "Another change is waiting for the endpoint to confirm it.";
  }
  return "";
}

const reasons = computed(() => {
  const all = (["reschedule", "trigger", "cancel", "forget"] as TimeoutAction[]).map(denial);
  return [...new Set(all.filter((r) => r !== ""))];
});

const dueInput = ref("");
const editPayload = ref(false);
const payloadText = ref("");
const payloadView = computed(() => describePayload(details.value?.payload));
const editableLanguage = computed(() => payloadLanguage(details.value?.payload?.contentType));
const canEditPayload = computed(() => payloadView.value.kind === "text");

watch(
  () => [details.value?.timeoutId, details.value?.version] as const,
  () => {
    dueInput.value = isoToUtcInput(details.value?.dueUtc);
    editPayload.value = false;
    payloadText.value = payloadView.value.kind === "text" ? payloadView.value.text : "";
  },
  { immediate: true }
);

const dueIso = computed(() => utcInputToIso(dueInput.value));
const payloadError = computed(() => (editPayload.value && editableLanguage.value ? validatePayloadText(editableLanguage.value, payloadText.value) : undefined));
const formError = computed(() => (dueIso.value ? payloadError.value : "Enter a valid due date and time."));

async function reschedule() {
  if (!details.value || !dueIso.value || formError.value) return;
  const body: { dueUtc: string; payload?: { contentType: string; bytes: string } } = { dueUtc: dueIso.value };
  const original = payloadView.value;
  if (editPayload.value && original.kind === "text" && isPayloadTextChanged(original.text, payloadText.value)) {
    body.payload = { contentType: original.contentType, bytes: encodeBase64Utf8(payloadText.value) };
  }
  await store.runAction("reschedule", body);
}

const confirming = ref<"trigger" | "cancel" | "forget">();

const confirmTexts = computed(() => {
  const name = details.value ? timeoutName(details.value) : "this timeout";
  return {
    trigger: { heading: "Trigger the timeout now", body: `The endpoint will receive ${name} as soon as it processes the command, and the saga handles it as if it were due.` },
    cancel: { heading: "Cancel the timeout", body: `The endpoint will discard ${name}. The saga does not receive it. This cannot be undone.` },
    forget: { heading: "Forget the timeout", body: `ServiceControl will stop showing ${name}. The endpoint is not told, so the timeout still fires if it exists there. Use this for timeouts that no longer exist in the endpoint.` },
  };
});

async function confirm() {
  const action = confirming.value;
  confirming.value = undefined;
  if (!action) return;
  const result = await store.runAction(action);
  if (result === "forgotten") emit("forgotten");
}
</script>

<template>
  <section class="actions" aria-label="timeout-actions">
    <h2>Actions</h2>
    <p class="version-note" role="note">The page shows version {{ details?.version }}. If the timeout changes before you apply an action, the action is rejected.</p>

    <div class="field">
      <label for="timeout-due">New due date and time (UTC)</label>
      <input id="timeout-due" v-model="dueInput" type="datetime-local" class="form-control" :disabled="!!denial('reschedule')" />
    </div>

    <div v-if="canEditPayload" class="field">
      <label class="edit-payload"><input v-model="editPayload" type="checkbox" :disabled="!!denial('reschedule')" /> Edit the payload</label>
      <template v-if="editPayload">
        <CodeEditor v-model="payloadText" :language="editableLanguage" :read-only="false" :show-gutter="false" aria-label="Edit timeout payload" />
        <p class="payload-warning">A payload change takes effect only when the timeout is rescheduled. The endpoint rejects a payload it cannot read.</p>
      </template>
    </div>
    <p v-if="formError && !denial('reschedule')" class="form-error" role="alert">{{ formError }}</p>

    <div class="buttons">
      <PermissionGate :allowed="!denial('reschedule')" :reason="denial('reschedule')">
        <ActionButton variant="primary" :disabled="!!denial('reschedule') || !!formError" :loading="submitting === 'reschedule'" @click="reschedule">Reschedule</ActionButton>
      </PermissionGate>
      <PermissionGate :allowed="!denial('trigger')" :reason="denial('trigger')">
        <ActionButton :disabled="!!denial('trigger')" :loading="submitting === 'trigger'" @click="confirming = 'trigger'">Trigger now</ActionButton>
      </PermissionGate>
      <PermissionGate :allowed="!denial('cancel')" :reason="denial('cancel')">
        <ActionButton variant="danger" :disabled="!!denial('cancel')" :loading="submitting === 'cancel'" @click="confirming = 'cancel'">Cancel timeout</ActionButton>
      </PermissionGate>
      <PermissionGate :allowed="!denial('forget')" :reason="denial('forget')">
        <ActionButton :disabled="!!denial('forget')" :loading="submitting === 'forget'" @click="confirming = 'forget'">Forget</ActionButton>
      </PermissionGate>
    </div>

    <ul v-if="reasons.length" class="reasons" aria-label="action-restrictions">
      <li v-for="reason in reasons" :key="reason">{{ reason }}</li>
    </ul>

    <p class="help">"Trigger now" reschedules the timeout to the current time. It still goes through the endpoint's main input queue. "Forget" removes the timeout from ServiceControl only.</p>

    <ConfirmDialog v-if="confirming" :heading="confirmTexts[confirming].heading" :body="confirmTexts[confirming].body" @confirm="confirm" @cancel="confirming = undefined" />
  </section>
</template>

<style scoped>
h2 {
  font-size: 18px;
}

.version-note {
  background: #e8f4f8;
  border: 1px solid #b6dce8;
  border-radius: 4px;
  padding: 8px 12px;
}

.field {
  margin: 12px 0;
}

.field label {
  font-weight: 400;
  font-size: 13px;
  color: #4d5555;
}

.edit-payload {
  display: flex;
  align-items: center;
  gap: 6px;
}

.payload-warning,
.help {
  font-size: 12px;
  color: #6c757d;
}

.form-error {
  color: #ce4844;
}

.buttons {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
}

.reasons {
  margin: 12px 0 0;
  padding-left: 18px;
  font-size: 13px;
  color: #4d5555;
}
</style>
