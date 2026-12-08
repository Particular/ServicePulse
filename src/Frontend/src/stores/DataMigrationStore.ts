import { acceptHMRUpdate, defineStore } from "pinia";
import { computed, reactive, ref, watch } from "vue";
import { TYPE } from "vue-toastification";
import serviceControlClient from "@/components/serviceControlClient";
import { useIsServiceControlTooOldForDataMigration } from "@/components/datamigration/isDataMigrationSupported";
import { formatCopiesFrom } from "@/composables/migrationDateFormat";
import { ApiRoutes } from "@/composables/apiRoutes";
import { useAllowedRoutes } from "@/composables/useAllowedRoutes";
import { useShowToast } from "@/composables/toast";
import { useTimestampZone } from "@/composables/timestampZone";
import {
  categoryLabel,
  normalizeMigrationStatus,
  processedCount,
  type ChangeCopiesFromRequest,
  type ChangeCopiesFromResult,
  type MigrationAction,
  type MigrationActionResponse,
  type MigrationActionResult,
  type MigrationCategoryAction,
  type MigrationCategoryCounts,
  type MigrationPhaseKind,
  type MigrationCopiesFromResponse,
  type MigrationSeverity,
  type MigrationStartRequest,
  type MigrationStatusResponse,
  type NormalizedMigrationCategory,
  type NormalizedMigrationStatus,
} from "@/resources/DataMigration";
import { HttpError } from "@/utils/HttpError";

export type DataMigrationAvailability = "unknown" | "available" | "not-applicable" | "unsupported" | "forbidden" | "unreachable";
export type DataMigrationInFlightAction = MigrationAction | "copiesFrom";

export interface DataMigrationLoadError {
  at: string;
  message: string;
}

export const livePollIntervalMs = 5000;
export const idlePollIntervalMs = 60000;

export const copiesFromUnknownOutcomeText = "ServiceControl did not confirm the change, so the date may or may not have changed. The page now shows the current date.";
export const copiesFromForbiddenText = "You don't have permission to change migration dates.";
const copiesFromNotAcceptedText = "ServiceControl did not accept the change. Try again.";
const refusalStatuses = [400, 404, 409, 501];
export const startUnknownOutcomeText = "ServiceControl did not confirm the start, so the category may or may not have started. The page now shows the current state.";
export const startForbiddenText = "You don't have permission to start migration categories.";
const actionNotAcceptedText = "ServiceControl did not accept the request. Try again.";

export const categoryActionRoutes = {
  start: ApiRoutes.startMigrationCategory,
  pause: ApiRoutes.pauseMigrationCategory,
  resume: ApiRoutes.resumeMigrationCategory,
  retry: ApiRoutes.retryMigrationCategory,
  abandon: ApiRoutes.abandonMigrationCategory,
} as const satisfies Record<MigrationCategoryAction, unknown>;

const migrationRoutes = [ApiRoutes.viewMigration, ...Object.values(categoryActionRoutes), ApiRoutes.cancelMigration, ApiRoutes.acknowledgeMigration, ApiRoutes.changeMigrationCopiesFrom];

const emptyCategoryCounts: MigrationCategoryCounts = { total: 0, done: 0, abandoned: 0, failed: 0, copying: 0 };
const emptyOptionalCounts: NormalizedMigrationStatus["optional"] = { ...emptyCategoryCounts, not_started: 0, paused: 0, waiting: 0, copied_count: 0, skipped_count: 0, already_present_count: 0 };

type ActionPostOutcome = { ok: true } | { ok: false; status: number | null; body: MigrationActionResponse | null };

export const useDataMigrationStore = defineStore("DataMigrationStore", () => {
  const response = ref<NormalizedMigrationStatus | null>(null);
  const availability = ref<DataMigrationAvailability>("unknown");
  const lastLoadError = ref<DataMigrationLoadError | null>(null);
  const lastLoadedAt = ref<string | null>(null);
  const inFlight = reactive(new Map<string, number>());
  let refusedByServer = false;
  let latestRequestId = 0;
  let latestRefresh: Promise<void> = Promise.resolve();

  const { canCall, canAnyCall, ensureManifestLoaded } = useAllowedRoutes();
  const { zone } = useTimestampZone();
  const isServiceControlTooOld = useIsServiceControlTooOldForDataMigration();
  watch(isServiceControlTooOld, () => refresh());

  const isLive = computed(() => (availability.value === "available" || availability.value === "unreachable") && response.value !== null && response.value.phase !== "none");
  const isStale = computed(() => availability.value === "unreachable" && response.value !== null);
  const categories = computed(() => response.value?.categories ?? []);
  const optionalCategories = computed(() => categories.value.filter((category) => category.kind === "optional"));
  const orderedCategories = computed(() => orderCategories(categories.value));
  const allCounts = computed(() => ({
    total: categories.value.length,
    done: countState(categories.value, "done"),
    abandoned: countState(categories.value, "abandoned"),
    failed: countState(categories.value, "failed"),
    copying: countState(categories.value, "copying"),
    waiting: countState(categories.value, "waiting"),
    paused: countState(categories.value, "paused"),
    not_started: countState(categories.value, "notStarted"),
  }));
  const optionalRecords = computed(() => {
    const rows = optionalCategories.value;
    const processed = rows.reduce((sum, category) => sum + processedCount(category), 0);
    const total = rows.reduce((sum, category) => sum + (typeof category.source_total === "number" ? category.source_total : processedCount(category)), 0);
    const withTotal = rows.filter((category) => typeof category.source_total === "number").length;
    return { processed, total, hasTotal: withTotal > 0, atLeast: withTotal < rows.length, visible: total > 0 || processed > 0 };
  });
  const outstanding = computed(() => optionalCategories.value.filter((category) => category.operator_state !== "done" && category.operator_state !== "abandoned"));
  const finished = computed(() => response.value?.phase === "finished");
  const copierStopped = computed(() => {
    const status = response.value;
    return status?.copier.run_state === "stopped" && status.copier.has_error && status.phase !== "cancelling" && status.phase !== "finished";
  });
  const failedCategories = computed(() => optionalCategories.value.filter((category) => category.operator_state === "failed"));
  const failedCanRetry = computed(() => failedCategories.value.some((category) => category.available_actions.includes("retry")));
  // ServiceControl reports phase copying while any category copies, even when another is Failed
  const failedWhileCopying = computed(() => response.value?.phase === "copying" && failedCategories.value.length > 0);
  const phaseKind = computed<MigrationPhaseKind | null>(() => {
    if (!response.value) {
      return null;
    }
    if (copierStopped.value) {
      return "copierStopped";
    }
    return failedWhileCopying.value ? "failedWhileCopying" : response.value.phase;
  });
  const severity = computed<MigrationSeverity>(() => {
    if (!isLive.value) {
      return "none";
    }

    return phaseKind.value === "copierStopped" || phaseKind.value === "failedWhileCopying" || phaseKind.value === "failed" ? "warning" : "info";
  });
  const showNavItem = computed(() => isLive.value);
  const showDashboardBanner = computed(() => isLive.value);
  const pollIntervalMs = computed(() => {
    if (availability.value === "forbidden") {
      return 0;
    }

    return isLive.value && !finished.value ? livePollIntervalMs : idlePollIntervalMs;
  });
  const optionalCounts = computed(() => response.value?.optional ?? emptyOptionalCounts);

  const canCancel = computed(() => (response.value?.available_actions.includes("cancel") ?? false) && canCall(ApiRoutes.cancelMigration));
  const canAcknowledge = computed(() => (response.value?.available_actions.includes("acknowledge") ?? false) && canCall(ApiRoutes.acknowledgeMigration));
  const canCallCategoryAction = (action: MigrationCategoryAction) => canCall(categoryActionRoutes[action]);
  const isInFlight = (action: DataMigrationInFlightAction, categoryId: string | null = null) => inFlight.has(inFlightKey(action, categoryId));
  const canChangeCopiesFromRoute = computed(() => canCall(ApiRoutes.changeMigrationCopiesFrom));

  function timeLeftFor(category: NormalizedMigrationCategory) {
    const status = response.value;
    if (!status || category.operator_state !== "copying" || status.copier.run_state !== "running" || status.copier.current_category_id !== category.category_id) {
      return undefined;
    }

    const total = category.source_total;
    const rate = category.rows_per_second;
    if (typeof total !== "number" || total <= 0 || typeof rate !== "number" || rate <= 0) {
      return undefined;
    }

    const remaining = total - processedCount(category);
    return remaining > 0 ? remaining / rate : undefined;
  }

  const isLastOutstanding = (categoryId: string) => outstanding.value.length === 1 && outstanding.value[0].category_id === categoryId;

  function namesIn(state: NormalizedMigrationCategory["operator_state"]) {
    return optionalCategories.value.filter((category) => category.operator_state === state).map((category) => categoryLabel(category.category_id));
  }

  function findCategory(categoryId: string) {
    return categories.value.find((category) => category.category_id === categoryId);
  }

  async function refresh() {
    if (refusedByServer) {
      return;
    }

    const requestId = ++latestRequestId;
    const request = load(requestId);
    latestRefresh = request;

    await request;
    await settleLatestRefresh(request);
  }

  async function settleLatestRefresh(settled: Promise<void>) {
    if (latestRefresh === settled) {
      return;
    }

    const next = latestRefresh;
    await next.catch(() => undefined);
    await settleLatestRefresh(next);
  }

  async function load(requestId: number) {
    const isLatest = () => requestId === latestRequestId;

    await ensureManifestLoaded();
    if (!isLatest()) {
      return;
    }
    if (isServiceControlTooOld.value) {
      markUnsupported();
      return;
    }
    if (!canCall(ApiRoutes.viewMigration)) {
      response.value = null;
      lastLoadedAt.value = null;
      // Every role holds error:migration:view, so a manifest without any migration route comes from a ServiceControl that predates the API
      availability.value = canAnyCall(migrationRoutes) ? "forbidden" : "unsupported";
      return;
    }

    try {
      const [, data] = await serviceControlClient.fetchTypedFromServiceControl<MigrationStatusResponse>("migration");
      if (!isLatest()) {
        return;
      }
      const status = normalizeMigrationStatus(data);
      response.value = status;
      lastLoadedAt.value = new Date().toISOString();
      availability.value = status.phase === "none" ? "not-applicable" : "available";
      lastLoadError.value = null;
    } catch (error) {
      if (!isLatest()) {
        return;
      }
      const status = error instanceof HttpError ? error.status : null;
      if (status === 404 || status === 501 || status === 403) {
        response.value = null;
        lastLoadedAt.value = null;
        lastLoadError.value = null;
        availability.value = status === 404 ? "unsupported" : status === 501 ? "not-applicable" : "forbidden";
        refusedByServer = status === 403;
        return;
      }

      availability.value = "unreachable";
      lastLoadError.value = { at: new Date().toISOString(), message: error instanceof Error ? error.message : String(error) };
    }
  }

  function markUnsupported() {
    response.value = null;
    lastLoadedAt.value = null;
    lastLoadError.value = null;
    availability.value = "unsupported";
  }

  async function trackInFlight<T>(action: DataMigrationInFlightAction, categoryId: string | null, work: () => Promise<T>) {
    const key = inFlightKey(action, categoryId);
    inFlight.set(key, (inFlight.get(key) ?? 0) + 1);
    try {
      return await work();
    } finally {
      const remaining = (inFlight.get(key) ?? 1) - 1;
      if (remaining > 0) {
        inFlight.set(key, remaining);
      } else {
        inFlight.delete(key);
      }
    }
  }

  function postAction(suffix: string, action: MigrationAction, categoryId: string | null, body: object | null = null): Promise<ActionPostOutcome> {
    return trackInFlight(action, categoryId, () => sendAction(suffix, body));
  }

  async function sendAction(suffix: string, body: object | null): Promise<ActionPostOutcome> {
    let result: Response;
    try {
      result = await serviceControlClient.postToServiceControl(suffix, body);
    } catch {
      await refresh();
      return { ok: false, status: null, body: null };
    }

    if (result.ok) {
      await refresh();
      return { ok: true };
    }

    const parsed = result.status === 403 ? null : await readJson<MigrationActionResponse>(result);
    if (result.status === 409 || (result.status >= 500 && result.status !== 501)) {
      await refresh();
    }
    return { ok: false, status: result.status, body: parsed };
  }

  function reportActionFailure(title: string, outcome: Exclude<ActionPostOutcome, { ok: true }>): MigrationActionResult {
    if (outcome.status === 403) {
      return { ok: false, status: 403, reason: null };
    }
    if (outcome.status === null) {
      const reason = "ServiceControl could not be reached. Try again.";
      useShowToast(TYPE.ERROR, title, reason);
      return { ok: false, status: null, reason };
    }
    if (outcome.status === 409) {
      const reason = outcome.body?.reason ?? "The migration changed before the request arrived.";
      useShowToast(TYPE.INFO, title, reason);
      return { ok: false, status: 409, reason };
    }
    const reason = outcome.body?.reason ?? actionNotAcceptedText;
    useShowToast(TYPE.ERROR, title, reason);
    return { ok: false, status: outcome.status, reason };
  }

  function categoryActionSuffix(categoryId: string, action: MigrationCategoryAction) {
    return `migration/categories/${encodeURIComponent(categoryId)}/${action}`;
  }

  async function runCategoryAction(categoryId: string, action: MigrationCategoryAction): Promise<MigrationActionResult> {
    const label = categoryLabel(categoryId);
    const outcome = await postAction(categoryActionSuffix(categoryId, action), action, categoryId);
    if (outcome.ok) {
      if (action === "abandon") {
        useShowToast(TYPE.SUCCESS, "Category abandoned", `${label} is abandoned. The rows it copied stay in SQL.`);
      }
      return { ok: true };
    }

    return reportActionFailure(`Could not ${action} ${label}`, outcome);
  }

  async function startFrom(categoryId: string, copiesFrom: string | null): Promise<MigrationActionResult> {
    const request: MigrationStartRequest = { copies_from: copiesFrom };
    const outcome = await postAction(categoryActionSuffix(categoryId, "start"), "start", categoryId, request);
    if (outcome.ok) {
      return { ok: true };
    }
    if (outcome.status === null || (outcome.status >= 500 && outcome.status !== 501)) {
      return { ok: false, status: outcome.status, reason: startUnknownOutcomeText };
    }
    if (outcome.status === 403) {
      return { ok: false, status: 403, reason: startForbiddenText };
    }
    return { ok: false, status: outcome.status, reason: refusalStatuses.includes(outcome.status) ? (outcome.body?.reason ?? actionNotAcceptedText) : actionNotAcceptedText };
  }

  async function cancel(): Promise<MigrationActionResult> {
    const outcome = await postAction("migration/cancel", "cancel", null);
    if (outcome.ok) {
      useShowToast(TYPE.SUCCESS, "Migration cancelled", "The remaining optional categories were abandoned.");
      return { ok: true };
    }

    return reportActionFailure("Could not cancel the migration", outcome);
  }

  async function acknowledge(): Promise<MigrationActionResult> {
    const outcome = await postAction("migration/acknowledge", "acknowledge", null);
    if (outcome.ok) {
      useShowToast(TYPE.SUCCESS, "Migration marked complete", "The Data migration page and its nav item are removed.");
      return { ok: true };
    }

    return reportActionFailure("Could not mark the migration complete", outcome);
  }

  const start = (categoryId: string) => runCategoryAction(categoryId, "start");
  const pause = (categoryId: string) => runCategoryAction(categoryId, "pause");
  const resume = (categoryId: string) => runCategoryAction(categoryId, "resume");
  const retry = (categoryId: string) => runCategoryAction(categoryId, "retry");
  const abandon = (categoryId: string) => runCategoryAction(categoryId, "abandon");

  function changeCopiesFrom(categoryId: string, copiesFrom: string | null) {
    return trackInFlight("copiesFrom", categoryId, () => sendCopiesFromChange(categoryId, copiesFrom));
  }

  async function sendCopiesFromChange(categoryId: string, copiesFrom: string | null): Promise<ChangeCopiesFromResult> {
    const before = findCategory(categoryId);
    let result: Response;
    try {
      const request: ChangeCopiesFromRequest = { copies_from: copiesFrom };
      result = await serviceControlClient.putToServiceControl(`migration/categories/${encodeURIComponent(categoryId)}/copies-from`, request);
    } catch {
      await refresh();
      return { ok: false, status: null, reason: copiesFromUnknownOutcomeText, outcomeUnknown: true };
    }

    if (result.ok) {
      const body = await readJson<MigrationCopiesFromResponse>(result);
      const outcome = body?.outcome === "unchanged" ? "unchanged" : "changed";
      await refresh();
      if (outcome === "changed") {
        useShowToast(TYPE.SUCCESS, "Copy date changed", copiesFromChangedMessage(categoryId, copiesFrom, before, findCategory(categoryId)));
      }
      return { ok: true, outcome };
    }

    if (result.status >= 500 && result.status !== 501) {
      await refresh();
      return { ok: false, status: result.status, reason: copiesFromUnknownOutcomeText, outcomeUnknown: true };
    }

    if (result.status === 403) {
      return { ok: false, status: 403, reason: copiesFromForbiddenText, outcomeUnknown: false };
    }

    if (!refusalStatuses.includes(result.status)) {
      return { ok: false, status: result.status, reason: copiesFromNotAcceptedText, outcomeUnknown: false };
    }

    const body = await readJson<{ reason?: string | null; detail?: string | null; title?: string | null }>(result);
    if (result.status === 409) {
      await refresh();
    }
    return { ok: false, status: result.status, reason: body?.reason || body?.detail || body?.title || copiesFromRefusalFallback(result.status), outcomeUnknown: false };
  }

  function copiesFromChangedMessage(categoryId: string, copiesFrom: string | null, before: NormalizedMigrationCategory | undefined, after: NormalizedMigrationCategory | undefined) {
    const label = categoryLabel(categoryId);
    if (copiesFrom === null) {
      return `${label} copies everything RavenDB still holds.`;
    }

    const date = formatCopiesFrom(copiesFrom, zone.value);
    if (!before) {
      return `${label} copies from ${date}.`;
    }
    if (before.stored_state === "notStarted") {
      return `${label} copies from ${date} when it starts.`;
    }
    if (before.stored_state === "halted" || before.stored_state === "completeWithErrors") {
      return `${label} copies from ${date} after it is retried.`;
    }

    const previous = before.copy_range?.lower_bound === "date" ? before.copy_range.copies_from : null;
    if (previous === null || Date.parse(copiesFrom) > Date.parse(previous)) {
      return `${label} copies from ${date}. Rows already copied stay in SQL.`;
    }
    if (before.operator_state === "done" && after?.operator_state === "copying") {
      return `${label} copies back to ${date} and is copying again.`;
    }
    if (before.operator_state === "done" && after?.operator_state === "waiting") {
      return `${label} copies back to ${date} and is waiting to copy again.`;
    }
    return `${label} copies back to ${date}.`;
  }

  return {
    response,
    availability,
    lastLoadError,
    lastLoadedAt,
    isLive,
    isStale,
    optionalCategories,
    orderedCategories,
    allCounts,
    optionalRecords,
    outstanding,
    finished,
    copierStopped,
    failedCategories,
    failedCanRetry,
    failedWhileCopying,
    phaseKind,
    severity,
    showNavItem,
    showDashboardBanner,
    pollIntervalMs,
    optionalCounts,
    canCancel,
    canAcknowledge,
    canCallCategoryAction,
    isInFlight,
    canChangeCopiesFromRoute,
    timeLeftFor,
    isLastOutstanding,
    namesIn,
    refresh,
    start,
    startFrom,
    pause,
    resume,
    retry,
    abandon,
    cancel,
    acknowledge,
    changeCopiesFrom,
  };
});

function inFlightKey(action: DataMigrationInFlightAction, categoryId: string | null) {
  return `${action}|${categoryId ?? ""}`;
}

function countState(categories: NormalizedMigrationCategory[], state: NormalizedMigrationCategory["operator_state"]) {
  return categories.filter((category) => category.operator_state === state).length;
}

const settledRank = 5;

function orderRank(category: NormalizedMigrationCategory) {
  switch (category.operator_state) {
    case "failed":
      return 0;
    case "copying":
      return 1;
    case "waiting":
      return 2;
    case "paused":
      return 3;
    case "done":
    case "abandoned":
      return settledRank;
    default:
      return 4;
  }
}

function newestFirst(first: string | null, second: string | null) {
  if (first === null || second === null) {
    return first === second ? 0 : first === null ? 1 : -1;
  }
  return Date.parse(second) - Date.parse(first);
}

function orderCategories(categories: NormalizedMigrationCategory[]) {
  return categories
    .map((category, index) => ({ category, index, rank: orderRank(category) }))
    .sort((first, second) => {
      const byRank = first.rank - second.rank;
      if (byRank !== 0) {
        return byRank;
      }
      const byTime = first.rank === settledRank ? newestFirst(first.category.settled_at, second.category.settled_at) : newestFirst(first.category.started_at, second.category.started_at);
      return byTime !== 0 ? byTime : first.index - second.index;
    })
    .map((entry) => entry.category);
}

function copiesFromRefusalFallback(status: number) {
  switch (status) {
    case 400:
      return "ServiceControl did not accept this date.";
    case 404:
      return "This version of ServiceControl cannot change migration dates.";
    case 409:
      return "The migration changed while this dialog was open, so the date did not change.";
    default:
      return copiesFromNotAcceptedText;
  }
}

async function readJson<T>(response: Response): Promise<T | null> {
  try {
    return (await response.json()) as T;
  } catch {
    return null;
  }
}

if (import.meta.hot) {
  import.meta.hot.accept(acceptHMRUpdate(useDataMigrationStore, import.meta.hot));
}

export type DataMigrationStore = ReturnType<typeof useDataMigrationStore>;
