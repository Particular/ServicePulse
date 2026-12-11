import { acceptHMRUpdate, defineStore } from "pinia";
import { computed, ref } from "vue";
import serviceControlClient from "@/components/serviceControlClient";
import { HttpError } from "@/utils/HttpError";
import { pendingOperationId, type TimeoutDetails, type TimeoutHistoryEntry, type TimeoutOperation, type TimeoutPayload } from "@/resources/Timeout";

export type TimeoutAction = "reschedule" | "trigger" | "cancel" | "forget";

export type TimeoutNotice = { kind: "info" | "success" | "warning" | "error"; title: string; message: string };

// Mutable so tests can poll quickly.
export const operationPolling = { intervalMs: 2000 };

export const rejectionReasons: Record<string, string> = {
  timeoutNotFound: "The timeout no longer exists in the endpoint. It probably fired or was canceled first.",
  versionMismatch: "The timeout changed before the endpoint processed the command.",
  sagaNotFound: "The saga instance no longer exists.",
  invalidPayload: "The endpoint could not read the edited payload.",
  routingMissing: "The endpoint did not report the routing information it needs to find the timeout.",
  unsupported: "The endpoint does not support this change.",
};

export function describeRejection(reason: string | null | undefined): string {
  if (!reason) return "The endpoint rejected the change.";
  return rejectionReasons[reason] ?? `The endpoint rejected the change: ${reason}.`;
}

const actionVerb: Record<TimeoutAction, string> = { reschedule: "Reschedule", trigger: "Trigger now", cancel: "Cancel", forget: "Forget" };

export const useTimeoutDetailsStore = defineStore("TimeoutDetailsStore", () => {
  const details = ref<TimeoutDetails>();
  const history = ref<TimeoutHistoryEntry[]>([]);
  const loading = ref(false);
  const notFound = ref(false);
  const failedToLoad = ref(false);
  const submitting = ref<TimeoutAction>();
  const operationId = ref<string>();
  const notice = ref<TimeoutNotice>();
  // Actions the endpoint's protocol version cannot perform, learned from 422 responses.
  const unsupportedActions = ref<TimeoutAction[]>([]);

  let timeoutId = "";
  let pollTimer: ReturnType<typeof setTimeout> | undefined;
  let pollGeneration = 0;

  // An operation is pending from the moment the command is accepted until the endpoint reports its outcome.
  const operationPending = computed(() => operationId.value !== undefined);

  const path = () => `timeouts/${encodeURIComponent(timeoutId)}`;

  async function fetchDetails() {
    try {
      const [, data] = await serviceControlClient.fetchTypedFromServiceControl<TimeoutDetails>(path());
      details.value = data;
      notFound.value = false;
      failedToLoad.value = false;
    } catch (e) {
      if (e instanceof HttpError && e.status === 404) {
        notFound.value = true;
        details.value = undefined;
      } else {
        failedToLoad.value = true;
      }
    }
  }

  async function fetchHistory() {
    try {
      const [, data] = await serviceControlClient.fetchTypedFromServiceControl<TimeoutHistoryEntry[]>(`${path()}/history`);
      history.value = data;
    } catch {
      // The history is supplementary; keep what is shown.
    }
  }

  async function reload() {
    await Promise.all([fetchDetails(), fetchHistory()]);
  }

  async function load(id: string) {
    if (id !== timeoutId) {
      reset();
      timeoutId = id;
    }
    loading.value = details.value === undefined;
    try {
      await reload();
    } finally {
      loading.value = false;
    }
    const pending = details.value ? pendingOperationId(details.value) : undefined;
    if (pending && operationId.value !== pending) {
      watchOperation(pending);
    }
  }

  function reset() {
    stopPolling();
    timeoutId = "";
    details.value = undefined;
    history.value = [];
    loading.value = false;
    notFound.value = false;
    failedToLoad.value = false;
    submitting.value = undefined;
    operationId.value = undefined;
    notice.value = undefined;
    unsupportedActions.value = [];
  }

  function stopPolling() {
    pollGeneration++;
    clearTimeout(pollTimer);
    pollTimer = undefined;
  }

  function watchOperation(id: string) {
    stopPolling();
    operationId.value = id;
    const generation = pollGeneration;
    const poll = async () => {
      let operation: TimeoutOperation | undefined;
      try {
        [, operation] = await serviceControlClient.fetchTypedFromServiceControl<TimeoutOperation>(`timeouts/operations/${encodeURIComponent(id)}`);
      } catch {
        // A failed poll is retried on the next tick.
      }
      if (generation !== pollGeneration) return;
      if (operation?.status === "succeeded" || operation?.status === "rejected") {
        operationId.value = undefined;
        notice.value =
          operation.status === "succeeded" ? { kind: "success", title: "Change applied", message: "The endpoint confirmed the change." } : { kind: "error", title: "The endpoint rejected the change", message: describeRejection(operation.reason) };
        await reload();
        return;
      }
      pollTimer = setTimeout(poll, operationPolling.intervalMs);
    };
    void poll();
  }

  // Returns "forgotten" when the page should leave the timeout, otherwise undefined.
  async function runAction(action: TimeoutAction, extra: { dueUtc?: string; payload?: TimeoutPayload } = {}): Promise<"forgotten" | undefined> {
    if (!details.value || submitting.value) return undefined;
    const expectedVersion = details.value.version;
    submitting.value = action;
    notice.value = undefined;
    try {
      const response = await serviceControlClient.postToServiceControl(`${path()}/${action}`, { expectedVersion, ...extra });
      if (response.status === 409) {
        await reload();
        notice.value = {
          kind: "warning",
          title: "The timeout changed",
          message: `${actionVerb[action]} was not sent. You were looking at version ${expectedVersion}, and the timeout changed in the meantime. The page now shows the current version. Check it and try again.`,
        };
        return undefined;
      }
      if (response.status === 403) {
        notice.value = { kind: "error", title: "Not allowed", message: "You do not have permission to change timeouts." };
        return undefined;
      }
      if (response.status === 404) {
        notFound.value = true;
        details.value = undefined;
        return undefined;
      }
      if (response.status === 422) {
        if (!unsupportedActions.value.includes(action)) unsupportedActions.value = [...unsupportedActions.value, action];
        notice.value = { kind: "warning", title: "Endpoint upgrade needed", message: `${actionVerb[action]} is not supported by the version of the saga timeouts protocol the endpoint uses. Upgrade the endpoint to use it.` };
        return undefined;
      }
      if (!response.ok) {
        notice.value = { kind: "error", title: `${actionVerb[action]} failed`, message: `ServiceControl answered ${response.status} ${response.statusText ?? ""}`.trim() };
        return undefined;
      }
      if (action === "forget") {
        return "forgotten";
      }
      const body = (await response.json().catch(() => undefined)) as { operationId?: string } | undefined;
      if (body?.operationId) {
        watchOperation(body.operationId);
        notice.value = { kind: "info", title: "Waiting for the endpoint", message: "The command is sent. The endpoint confirms or rejects it, usually within seconds." };
      } else {
        await reload();
      }
      return undefined;
    } catch {
      notice.value = { kind: "error", title: `${actionVerb[action]} failed`, message: "ServiceControl could not be reached." };
      return undefined;
    } finally {
      submitting.value = undefined;
    }
  }

  return { details, history, loading, notFound, failedToLoad, submitting, operationId, operationPending, notice, unsupportedActions, load, reload, reset, stopPolling, runAction };
});

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useTimeoutDetailsStore, import.meta.hot));
}
