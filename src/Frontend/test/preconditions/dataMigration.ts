import type { SetupFactoryOptions } from "../driver";
import type {
  MigrationAction,
  MigrationActionOutcome,
  MigrationActionResponse,
  MigrationCategoryAction,
  MigrationCategoryCounts,
  MigrationCategoryStatus,
  MigrationCopierStatus,
  MigrationCopiesFromLock,
  MigrationCopiesFromOutcome,
  MigrationCopiesFromResponse,
  MigrationCopyRange,
  MigrationOperatorState,
  MigrationOptionalCategoryCounts,
  MigrationPhase,
  MigrationStatusResponse,
  MigrationStoredState,
} from "@/resources/DataMigration";
import { migrationActionOutcomeTemplate, migrationStatusTemplate } from "../mocks/data-migration-template";

export type DataMigrationStatusScenario =
  | "none"
  | "not-started"
  | "waiting"
  | "copying"
  | "copying-without-totals"
  | "copying-missing-total"
  | "paused"
  | "cancelling"
  | "failed"
  | "failed-reader"
  | "failed-while-copying"
  | "source-unreachable"
  | "source-unreachable-reader"
  | "finished"
  | "finished-all-done"
  | "finished-to-acknowledge";

export interface MigrationMockResult<TBody> {
  httpStatus: number;
  body: TBody;
}

export interface CopiesFromRequestRecord {
  categoryId: string;
  body: unknown;
}

export interface MigrationActionRequestRecord {
  action: MigrationAction;
  categoryId: string | null;
  body: unknown;
}

const migrationUrl = () => `${window.defaultConfig.service_control_url}migration`;
const copiesFromUrl = () => `${migrationUrl()}/categories/:categoryId/copies-from`;
const categoryActionUrl = (action: MigrationCategoryAction) => `${migrationUrl()}/categories/:categoryId/${action}`;
const actionUrl = (action: MigrationAction) => (action === "cancel" || action === "acknowledge" ? `${migrationUrl()}/${action}` : categoryActionUrl(action));
const categoryActions: MigrationCategoryAction[] = ["start", "pause", "resume", "retry", "abandon"];
// ServiceControl decides these from the category registry; the mock keeps the same two facts by id.
const windowedCategoryIds = new Set(["EventLog", "ArchivedAndResolvedFailedMessages"]);
const nonRetryableCategoryIds = new Set(["EventLog"]);
const defaultEarliest = "2026-11-04T00:00:00Z";
const defaultLatest = "2026-11-18T01:12:40Z";

let sharedStatus = migrationStatusTemplate("none");
let cancelCompletesOnNextGet = false;

const nowIso = () => toWholeSecond(new Date().toISOString());

export function dataMigrationMockStatus(): MigrationStatusResponse {
  return structuredClone(sharedStatus);
}

export function createMigrationCategory(overrides: Partial<MigrationCategoryStatus> & Pick<MigrationCategoryStatus, "category_id">): MigrationCategoryStatus {
  const kind = overrides.kind === undefined ? "optional" : overrides.kind;
  const storedState = overrides.stored_state === undefined ? "notStarted" : overrides.stored_state;
  const category: MigrationCategoryStatus = {
    kind,
    order: 1,
    operator_state: operatorStateFor(storedState),
    stored_state: storedState,
    copyable: true,
    copied_count: 0,
    skipped_count: 0,
    already_present_count: 0,
    skip_reasons: [],
    has_error: false,
    available_actions: [],
    version: storedState === null ? 0 : 1,
    ...(kind === "optional" && windowedCategoryIds.has(overrides.category_id) ? { copy_range: defaultCopyRange(storedState) } : {}),
    ...overrides,
  };
  return withoutNulls(category);
}

export function createMigrationStatus(overrides: Partial<MigrationStatusResponse> = {}): MigrationStatusResponse {
  const { phase, available_actions, required, optional, ...rest } = overrides;
  const status = recomputeMigrationStatus({ ...migrationStatusTemplate("copying"), ...rest });
  return {
    ...status,
    ...(phase === undefined ? {} : { phase }),
    ...(available_actions === undefined ? {} : { available_actions }),
    ...(required === undefined ? {} : { required }),
    ...(optional === undefined ? {} : { optional }),
  };
}

export function createMigrationStatusFor(scenario: DataMigrationStatusScenario): MigrationStatusResponse {
  const status = createScenarioStatus(scenario);
  return scenario === "copying-without-totals" || scenario === "copying-missing-total" ? status : withOptionalTotals(status);
}

function createScenarioStatus(scenario: DataMigrationStatusScenario): MigrationStatusResponse {
  switch (scenario) {
    case "none":
    case "waiting":
    case "copying":
    case "paused":
    case "cancelling":
    case "finished":
      return migrationStatusTemplate(scenario);
    case "not-started":
      return migrationStatusTemplate("notStarted");
    case "copying-without-totals":
      return withoutSourceTotals(migrationStatusTemplate("copying"));
    case "copying-missing-total": {
      const status = withOptionalTotals(migrationStatusTemplate("copying"));
      delete findCategory(status, "ArchivedAndResolvedFailedMessages").source_total;
      return status;
    }
    case "finished-to-acknowledge": {
      const status = migrationStatusTemplate("finished");
      status.available_actions = ["acknowledge"];
      return status;
    }
    case "failed":
      return migrationStatusTemplate("failed.manage");
    case "failed-reader":
      return migrationStatusTemplate("failed.reader");
    case "failed-while-copying": {
      const status = migrationStatusTemplate("copying");
      const failedEventLog = findCategory(migrationStatusTemplate("failed.manage"), "EventLog");
      status.categories = status.categories.map((row) => (row.category_id === failedEventLog.category_id ? failedEventLog : row));
      return recomputeMigrationStatus(status);
    }
    case "source-unreachable":
      return migrationStatusTemplate("stopped.manage");
    case "source-unreachable-reader":
      return migrationStatusTemplate("stopped.reader");
    case "finished-all-done": {
      const status = migrationStatusTemplate("finished");
      for (const category of status.categories.filter((row) => row.stored_state === "abandoned")) {
        settle(category, category.settled_at ?? nowIso());
      }
      return recomputeMigrationStatus(status);
    }
  }
}

function withOptionalTotals(status: MigrationStatusResponse) {
  for (const category of status.categories.filter((row) => isOptional(row) && hasRow(row) && row.copyable && typeof row.source_total !== "number")) {
    const processed = category.copied_count + category.skipped_count + category.already_present_count;
    category.source_total = category.operator_state === "done" ? Math.max(processed, 1) : Math.max(processed * 2, 10000);
  }
  return status;
}

export function recomputeMigrationStatus(status: MigrationStatusResponse): MigrationStatusResponse {
  const optionalRows = status.categories.filter(isOptional);
  const requiredRows = status.categories.filter((category) => !isOptional(category));
  const copierStopped = isCopierStopped(status);
  for (const category of optionalRows.filter(isQueued)) {
    category.operator_state = status.copier.run_state === "running" && status.copier.current_category_id === category.category_id ? "copying" : "waiting";
  }

  status.required = countStates(requiredRows);
  status.optional = {
    ...countStates(optionalRows),
    not_started: optionalRows.filter((category) => category.operator_state === "notStarted").length,
    paused: optionalRows.filter((category) => category.operator_state === "paused").length,
    waiting: optionalRows.filter((category) => category.operator_state === "waiting").length,
    copied_count: sum(optionalRows, (category) => category.copied_count),
    skipped_count: sum(optionalRows, (category) => category.skipped_count),
    already_present_count: sum(optionalRows, (category) => category.already_present_count),
  } satisfies MigrationOptionalCategoryCounts;
  status.phase = deriveMigrationPhase(status);
  status.available_actions = availableMigrationActions(status.phase, copierStopped);
  for (const category of requiredRows) {
    category.available_actions = [];
  }
  for (const category of optionalRows) {
    category.available_actions = availableCategoryActions(category, status.phase, copierStopped);
    applyCopyRangeLock(status.phase, category);
  }
  return status;
}

export function deriveMigrationPhase(status: MigrationStatusResponse): MigrationPhase {
  if (status.categories.length === 0) {
    return "none";
  }

  const optionalRows = status.categories.filter(isOptional);
  const outstanding = optionalRows.filter((category) => hasRow(category) && !isFinished(category));
  const notStarted = optionalRows.filter((category) => !hasRow(category));
  if (outstanding.length === 0 && notStarted.length === 0) {
    return "finished";
  }
  if (status.cancel_requested_at) {
    return "cancelling";
  }
  if (outstanding.some((category) => isQueued(category) && category.copyable)) {
    return "copying";
  }
  if (outstanding.some((category) => category.operator_state === "failed")) {
    return "failed";
  }
  if (outstanding.some((category) => category.operator_state === "paused")) {
    return "paused";
  }
  return outstanding.length > 0 ? "waiting" : "notStarted";
}

export function availableMigrationActions(phase: MigrationPhase, copierStopped: boolean): MigrationAction[] {
  switch (phase) {
    case "notStarted":
    case "copying":
    case "paused":
    case "failed":
    case "waiting":
      return ["cancel"];
    case "cancelling":
      return copierStopped ? ["cancel"] : [];
    case "finished":
      return ["acknowledge"];
    default:
      return [];
  }
}

export function availableCategoryActions(category: MigrationCategoryStatus, phase: MigrationPhase, copierStopped: boolean): MigrationCategoryAction[] {
  if (!isOptional(category) || phase === "cancelling" || phase === "none") {
    return [];
  }

  switch (category.operator_state) {
    case "notStarted":
      return category.copyable ? ["start", "abandon"] : ["abandon"];
    case "copying":
    case "waiting":
      return copierStopped && category.has_error ? ["pause", "resume", "abandon"] : ["pause", "abandon"];
    case "paused":
      return ["resume", "abandon"];
    case "failed":
      return nonRetryableCategoryIds.has(category.category_id) ? ["abandon"] : ["retry", "abandon"];
    default:
      return [];
  }
}

export function applyCategoryAction(status: MigrationStatusResponse, categoryId: string, action: MigrationCategoryAction, now: string, copiesFrom: string | null = null): MigrationMockResult<MigrationActionResponse> {
  const category = status.categories.find((row) => row.category_id === categoryId);
  if (!category) {
    return refusedAction(404, "noSuchCategory", `This build does not know a category named ${categoryId}.`, status);
  }
  if (!availableCategoryActions(category, status.phase, isCopierStopped(status)).includes(action)) {
    return refusedAction(409, "notAvailable", notAvailableReason(status, category, action), status);
  }

  switch (action) {
    case "start": {
      const refusal = startRefusal(category, copiesFrom, status, now);
      if (refusal) {
        return refusedAction(400, "invalidCopiesFrom", refusal, status);
      }
      startCategory(category, copiesFrom, now);
      wakeCopier(status, now);
      break;
    }
    case "pause":
      category.stored_state = "paused";
      category.operator_state = "paused";
      category.version += 1;
      delete category.rows_per_second;
      if (status.copier.current_category_id === categoryId || isCopierStopped(status)) {
        wakeCopier(status, now);
      }
      break;
    case "resume":
      if (category.stored_state === "paused") {
        category.stored_state = "inProgress";
        category.operator_state = "copying";
        category.version += 1;
      }
      wakeCopier(status, now);
      break;
    case "retry":
      category.stored_state = "notStarted";
      category.operator_state = "copying";
      category.copied_count = 0;
      category.skipped_count = 0;
      category.already_present_count = 0;
      category.skip_reasons = [];
      category.has_error = false;
      category.version += 1;
      delete category.settled_at;
      delete category.last_error;
      delete category.copy_range?.copied_back_to;
      wakeCopier(status, now);
      break;
    case "abandon":
      abandon(category, now);
      if (status.copier.current_category_id === categoryId || isCopierStopped(status)) {
        wakeCopier(status, now);
      }
      break;
  }
  return acceptedAction(recomputeMigrationStatus(status));
}

export function applyMigrationCancel(status: MigrationStatusResponse, now: string): MigrationMockResult<MigrationActionResponse> {
  if (!availableMigrationActions(status.phase, isCopierStopped(status)).includes("cancel")) {
    return refusedAction(409, "notAvailable", status.phase === "cancelling" ? "A cancel is already pending." : "Nothing is left to cancel.", status);
  }

  status.cancel_requested_at = now;
  status.copier = withoutNulls<MigrationCopierStatus>({ ...status.copier, run_state: status.copier.run_state === "running" ? "stopping" : "idle" });
  dropRates(status);
  return acceptedAction(recomputeMigrationStatus(status));
}

export function applyMigrationAcknowledge(status: MigrationStatusResponse): MigrationMockResult<MigrationActionResponse> {
  if (!status.available_actions.includes("acknowledge")) {
    return refusedAction(409, "notAvailable", "The migration is not finished, so there is nothing to mark complete.", status);
  }

  status.categories = [];
  return acceptedAction(recomputeMigrationStatus(status));
}

export function completeMigrationCancel(status: MigrationStatusResponse, now: string): MigrationStatusResponse {
  for (const category of status.categories.filter((row) => isOptional(row) && !isFinished(row))) {
    abandon(category, now);
  }
  delete status.cancel_requested_at;
  status.copier = withoutNulls<MigrationCopierStatus>({ run_state: "idle", started_at: status.copier.started_at, stopped_at: now, has_error: false });
  dropRates(status);
  return recomputeMigrationStatus(status);
}

export function settleMigrationCategory(status: MigrationStatusResponse, categoryId: string, now: string): MigrationStatusResponse {
  const category = findCategory(status, categoryId);
  settle(category, now);
  if (status.copier.current_category_id === categoryId) {
    wakeCopier(status, now);
  }
  return recomputeMigrationStatus(status);
}

export function removeMigrationCategoryRetention(status: MigrationStatusResponse, categoryId = "ArchivedAndResolvedFailedMessages"): MigrationStatusResponse {
  const range = findCategory(status, categoryId).copy_range;
  if (range) {
    range.accepts_no_lower_bound = true;
    delete range.earliest;
    if (range.lower_bound) {
      range.lower_bound = "none";
      delete range.copies_from;
    }
  }
  return recomputeMigrationStatus(status);
}

export function lockMigrationCategory(status: MigrationStatusResponse, categoryId: string, lock: MigrationCopiesFromLock, now: string): MigrationStatusResponse {
  switch (lock) {
    case "copyFinished":
      for (const category of status.categories.filter((row) => isOptional(row) && !isFinished(row))) {
        settle(category, now);
      }
      delete status.cancel_requested_at;
      status.copier = withoutNulls<MigrationCopierStatus>({ run_state: "idle", started_at: status.copier.started_at, stopped_at: now, has_error: false });
      break;
    case "copyCancelling":
      status.cancel_requested_at = now;
      break;
    case "categoryNotStarted": {
      const category = findCategory(status, categoryId);
      delete category.stored_state;
      category.operator_state = "notStarted";
      break;
    }
    case "categoryAbandoned":
      abandon(findCategory(status, categoryId), now);
      break;
    case "categoryFailed": {
      const category = findCategory(status, categoryId);
      category.stored_state = "halted";
      category.operator_state = "failed";
      category.settled_at = now;
      break;
    }
  }
  return recomputeMigrationStatus(status);
}

export function applyCopiesFromChange(status: MigrationStatusResponse, categoryId: string, copiesFrom: string | null, now: string): MigrationMockResult<MigrationCopiesFromResponse> {
  const category = status.categories.find((row) => row.category_id === categoryId);
  const range = category?.copy_range;
  if (!category || !range) {
    return copiesFromRefusal(404, "noSuchCategory", `${categoryId} does not copy from a date, so it has no date to change.`, status);
  }
  if (!range.changeable) {
    const lock = (range.lock_reason ?? "copyFinished") as MigrationCopiesFromLock;
    return copiesFromRefusal(409, lock, lockReasonText(lock, categoryId), status);
  }

  const requested = copiesFrom === null ? null : toWholeSecond(copiesFrom);
  const stored = range.lower_bound === "date" ? (range.copies_from ?? null) : null;
  if ((requested === null && range.lower_bound === "none") || (requested !== null && stored !== null && Date.parse(requested) === Date.parse(stored))) {
    return { httpStatus: 200, body: { outcome: "unchanged", status: structuredClone(status) } };
  }

  const refusal = dateRefusal(categoryId, requested, range, now);
  if (refusal) {
    return copiesFromRefusal(400, "invalidCopiesFrom", refusal, status);
  }

  const earlier = requested === null || (stored !== null && isBefore(requested, stored));
  const copiedBackTo = range.copied_back_to ?? null;
  const cursorIsOlderThanRequested = copiedBackTo !== null && requested !== null && isBefore(copiedBackTo, requested);

  setLowerBound(range, requested);
  category.version += 1;

  if (category.stored_state === "complete" && earlier && !cursorIsOlderThanRequested) {
    category.stored_state = "inProgress";
    category.operator_state = "copying";
    delete category.settled_at;
  }
  if ((category.stored_state === "notStarted" || category.stored_state === "inProgress" || category.stored_state === "paused") && !cursorIsOlderThanRequested) {
    delete category.source_total;
  }

  return { httpStatus: 200, body: { outcome: "changed", status: structuredClone(recomputeMigrationStatus(status)) } };
}

export const hasDataMigrationStatus =
  (status: MigrationStatusResponse) =>
  ({ driver }: SetupFactoryOptions) => {
    sharedStatus = structuredClone(status);
    cancelCompletesOnNextGet = false;
    driver.mockEndpointDynamic(migrationUrl(), "get", () => {
      if (cancelCompletesOnNextGet) {
        cancelCompletesOnNextGet = false;
        completeMigrationCancel(sharedStatus, nowIso());
      }
      return Promise.resolve({ body: structuredClone(sharedStatus) });
    });
    return dataMigrationMockStatus();
  };

export const hasNoDataMigration = () => hasDataMigrationStatus(createMigrationStatusFor("none"));

export const hasDataMigrationNotSupported =
  () =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpoint(migrationUrl(), { status: 501, body: migrationActionOutcomeTemplate("not_supported") });
  };

export const hasOlderServiceControlWithoutMigration =
  () =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpoint(migrationUrl(), { status: 404, body: null });
  };

export const hasDataMigrationForbidden =
  () =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpoint(migrationUrl(), { status: 403, body: { error: "Forbidden", message: "You do not have permission to perform this action." } });
  };

export const hasDataMigrationNotStarted = () => hasDataMigrationStatus(createMigrationStatusFor("not-started"));

export const hasDataMigrationWaiting = () => hasDataMigrationStatus(createMigrationStatusFor("waiting"));

export const hasDataMigrationCopying = ({ withTotals = true }: { withTotals?: boolean } = {}) => hasDataMigrationStatus(createMigrationStatusFor(withTotals ? "copying" : "copying-without-totals"));

export const hasDataMigrationPaused = () => hasDataMigrationStatus(createMigrationStatusFor("paused"));

export const hasDataMigrationCancelling = () => hasDataMigrationStatus(createMigrationStatusFor("cancelling"));

export const hasDataMigrationFailedOptionalCategory = ({ reader = false }: { reader?: boolean } = {}) => hasDataMigrationStatus(createMigrationStatusFor(reader ? "failed-reader" : "failed"));

export const hasDataMigrationFailedWhileCopying = () => hasDataMigrationStatus(createMigrationStatusFor("failed-while-copying"));

export const hasDataMigrationSourceUnreachable = ({ reader = false }: { reader?: boolean } = {}) => hasDataMigrationStatus(createMigrationStatusFor(reader ? "source-unreachable-reader" : "source-unreachable"));

export const hasDataMigrationFinished = ({ abandoned = true }: { abandoned?: boolean } = {}) => hasDataMigrationStatus(createMigrationStatusFor(abandoned ? "finished" : "finished-all-done"));

export const hasDataMigrationActions =
  (initial?: MigrationStatusResponse) =>
  ({ driver }: SetupFactoryOptions) => {
    if (initial) {
      hasDataMigrationStatus(initial)({ driver });
    }

    const requests: MigrationActionRequestRecord[] = [];
    for (const action of categoryActions) {
      driver.mockEndpointDynamic(categoryActionUrl(action), "post", async (_url, params, request) => {
        const categoryId = String(params.categoryId);
        const body = await readBody(request);
        requests.push({ action, categoryId, body });
        const copiesFrom = body && typeof body === "object" && "copies_from" in body ? ((body as { copies_from?: string | null }).copies_from ?? null) : null;
        const result = applyCategoryAction(sharedStatus, categoryId, action, nowIso(), copiesFrom);
        return { body: result.body, status: result.httpStatus };
      });
    }
    driver.mockEndpointDynamic(`${migrationUrl()}/cancel`, "post", () => {
      requests.push({ action: "cancel", categoryId: null, body: null });
      const result = applyMigrationCancel(sharedStatus, nowIso());
      cancelCompletesOnNextGet = result.httpStatus === 202;
      return Promise.resolve({ body: result.body, status: result.httpStatus });
    });
    driver.mockEndpointDynamic(`${migrationUrl()}/acknowledge`, "post", () => {
      requests.push({ action: "acknowledge", categoryId: null, body: null });
      const result = applyMigrationAcknowledge(sharedStatus);
      return Promise.resolve({ body: result.body, status: result.httpStatus });
    });
    return { requests };
  };

export const hasDataMigrationActionFailing =
  (action: MigrationAction, status: number, body?: unknown) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = actionUrl(action);
    driver.mockEndpoint(url, { method: "post", status, body: (body ?? actionFailureBody(status)) as Record<string, unknown> });
  };

export const hasDataMigrationRequestPending =
  (action: MigrationAction | "copiesFrom") =>
  ({ driver }: SetupFactoryOptions) => {
    let release!: (result: { status: number; body: Record<string, unknown> }) => void;
    const pending = new Promise<{ status: number; body: Record<string, unknown> }>((resolve) => (release = resolve));
    driver.mockEndpointDynamic(action === "copiesFrom" ? copiesFromUrl() : actionUrl(action), action === "copiesFrom" ? "put" : "post", () => pending);
    return { release };
  };

export const hasDataMigrationActionUnconfirmed =
  (action: MigrationAction, { status }: { status?: number } = {}) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = actionUrl(action);
    if (status === undefined) {
      driver.mockEndpoint(url, { method: "post", networkError: true });
    } else {
      driver.mockEndpoint(url, { method: "post", status, body: { title: "An error occurred while processing your request.", status } });
    }
  };

export const hasDataMigrationCopyRanges =
  (overrides: Record<string, Partial<MigrationCopyRange> | null>) =>
  ({ driver }: SetupFactoryOptions) => {
    const status = dataMigrationMockStatus();
    for (const [categoryId, patch] of Object.entries(overrides)) {
      const category = findCategory(status, categoryId);
      if (patch === null) {
        delete category.copy_range;
      } else {
        category.copy_range = withoutNulls({ ...(category.copy_range ?? defaultCopyRange(category.stored_state ?? null)), ...patch });
      }
    }
    return hasDataMigrationStatus(status)({ driver });
  };

export const hasDataMigrationCategoryWithoutRetention =
  (categoryId?: string) =>
  ({ driver }: SetupFactoryOptions) =>
    hasDataMigrationStatus(removeMigrationCategoryRetention(dataMigrationMockStatus(), categoryId))({ driver });

export const hasDataMigrationCopiesFromChanges =
  () =>
  ({ driver }: SetupFactoryOptions) => {
    const requests: CopiesFromRequestRecord[] = [];
    driver.mockEndpointDynamic(copiesFromUrl(), "put", async (_url, params, request) => {
      const categoryId = String(params.categoryId);
      const body = (await readBody(request)) as { copies_from?: string | null } | null;
      requests.push({ categoryId, body });
      if (!body || typeof body !== "object" || !("copies_from" in body)) {
        return { status: 400, body: { title: "One or more validation errors occurred.", status: 400, errors: { CopiesFrom: ["The CopiesFrom field is required."] } } };
      }

      const result = applyCopiesFromChange(sharedStatus, categoryId, body.copies_from ?? null, nowIso());
      return { status: result.httpStatus, body: result.body };
    });
    return { requests };
  };

export const hasDataMigrationCopiesFromRefused =
  ({ status, outcome, reason, lockAs }: { status: number; outcome: MigrationCopiesFromOutcome; reason?: string; lockAs?: MigrationCopiesFromLock }) =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpointDynamic(copiesFromUrl(), "put", (_url, params) => {
      if (lockAs) {
        lockMigrationCategory(sharedStatus, String(params.categoryId), lockAs, nowIso());
      }
      const body: MigrationCopiesFromResponse = withoutNulls({ outcome, reason: reason ?? null, status: outcome === "notSupported" ? null : structuredClone(sharedStatus) });
      return Promise.resolve({ status, body });
    });
  };

export const hasDataMigrationCopiesFromUnconfirmed =
  ({ status }: { status?: number } = {}) =>
  ({ driver }: SetupFactoryOptions) => {
    if (status === undefined) {
      driver.mockEndpoint(copiesFromUrl(), { method: "put", networkError: true });
    } else {
      driver.mockEndpoint(copiesFromUrl(), { method: "put", status, body: { title: "An error occurred while processing your request.", status } });
    }
  };

export function lockReasonText(lock: MigrationCopiesFromLock, categoryId: string) {
  switch (lock) {
    case "copyFinished":
      return "The background copy is finished, so its dates can no longer change.";
    case "copyCancelling":
      return "The background copy is being cancelled, so its dates can no longer change.";
    case "categoryNotStarted":
      return `${categoryId} has not started. Choose its date when you start it.`;
    case "categoryAbandoned":
      return `${categoryId} is abandoned, so nothing copies it again and its date can no longer change.`;
    case "categoryFailed":
      return `${categoryId} is Failed and cannot be retried, so a new date would never take effect. Abandon it to keep what was copied.`;
  }
}

export function toWholeSecond(iso: string) {
  return new Date(Math.floor(Date.parse(iso) / 1000) * 1000).toISOString().replace(".000Z", "Z");
}

function notAvailableReason(status: MigrationStatusResponse, category: MigrationCategoryStatus, action: MigrationCategoryAction) {
  const id = category.category_id;
  if (!isOptional(category)) {
    return `${id} is copied before ServiceControl opens, so there is nothing to ${action} from here.`;
  }
  if (status.phase === "none") {
    return `No checkpoint row exists, so there is no data migration to ${action}.`;
  }
  if (status.phase === "cancelling") {
    return `The background copy is being cancelled, so there is nothing to ${action}.`;
  }
  if (!hasRow(category)) {
    return action === "start" ? `This build cannot copy ${id}, so it cannot start.` : `${id} has not started, so there is nothing to ${action}.`;
  }
  if (action === "retry" && category.operator_state === "failed") {
    return `${id} cannot be retried, because its copied rows cannot be told from live ones once ServiceControl has opened on SQL. Abandon it to keep what was copied.`;
  }
  return `${id} is ${pascal(category.operator_state)}, so ${action} is not available.`;
}

function startRefusal(category: MigrationCategoryStatus, copiesFrom: string | null, status: MigrationStatusResponse, now: string) {
  if (copiesFrom === null) {
    return null;
  }
  if (!category.copy_range) {
    return `${category.category_id} copies every row, so it takes no date.`;
  }
  return dateRefusal(category.category_id, toWholeSecond(copiesFrom), { ...category.copy_range, latest: category.copy_range.latest ?? status.host_opened_at ?? null }, now);
}

function dateRefusal(categoryId: string, requested: string | null, range: MigrationCopyRange, now: string) {
  if (requested === null) {
    return range.accepts_no_lower_bound ? null : `${categoryId} needs a date, because SQL keeps its rows only for its retention period. Choose ${range.earliest ?? "a date"} or later.`;
  }
  if (range.latest && isBefore(range.latest, requested)) {
    return `${categoryId} can copy from ${range.latest} at the latest, when ServiceControl first opened on SQL. RavenDB holds no newer rows.`;
  }
  if (!range.latest && isBefore(now, requested)) {
    return "The date must not be in the future.";
  }
  if (range.earliest && isBefore(requested, range.earliest)) {
    return `${categoryId} can copy from ${range.earliest} at the earliest. Older rows are past its retention period, so SQL deletes them soon after they are copied.`;
  }
  return null;
}

function startCategory(category: MigrationCategoryStatus, copiesFrom: string | null, now: string) {
  category.stored_state = "notStarted";
  category.operator_state = "copying";
  category.started_at = now;
  category.version += 1;
  if (category.copy_range) {
    setLowerBound(category.copy_range, copiesFrom === null ? (category.copy_range.earliest ?? null) : toWholeSecond(copiesFrom));
  }
}

function setLowerBound(range: MigrationCopyRange, copiesFrom: string | null) {
  if (copiesFrom === null) {
    range.lower_bound = "none";
    delete range.copies_from;
  } else {
    range.lower_bound = "date";
    range.copies_from = copiesFrom;
  }
}

function abandon(category: MigrationCategoryStatus, now: string) {
  if (!hasRow(category) && category.copy_range) {
    category.copy_range.lower_bound = "none";
    delete category.copy_range.copies_from;
  }
  category.stored_state = "abandoned";
  category.operator_state = "abandoned";
  category.settled_at = now;
  category.version += 1;
  delete category.rows_per_second;
}

function wakeCopier(status: MigrationStatusResponse, now: string) {
  for (const category of status.categories) {
    if (isQueued(category)) {
      category.has_error = false;
      delete category.last_error;
    }
  }
  const next = status.categories.find((category) => isOptional(category) && category.copyable && isQueued(category));
  status.copier = withoutNulls<MigrationCopierStatus>(
    next ? { run_state: "running", current_category_id: next.category_id, started_at: now, has_error: false } : { run_state: "idle", started_at: status.copier.started_at, stopped_at: now, has_error: false }
  );
  dropRates(status);
}

async function readBody(request: Request) {
  const text = await request.text().catch(() => "");
  if (!text) {
    return null;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    return text;
  }
}

function isBefore(first: string, second: string) {
  return Date.parse(first) < Date.parse(second);
}

function copiesFromRefusal(httpStatus: number, outcome: MigrationCopiesFromOutcome, reason: string, status: MigrationStatusResponse): MigrationMockResult<MigrationCopiesFromResponse> {
  return { httpStatus, body: { outcome, reason, status: structuredClone(status) } };
}

function refusedAction(httpStatus: number, outcome: MigrationActionOutcome, reason: string, status: MigrationStatusResponse): MigrationMockResult<MigrationActionResponse> {
  return { httpStatus, body: { outcome, reason, status: structuredClone(status) } };
}

function acceptedAction(status: MigrationStatusResponse): MigrationMockResult<MigrationActionResponse> {
  return { httpStatus: 202, body: { outcome: "accepted", status: structuredClone(status) } };
}

function actionFailureBody(status: number) {
  switch (status) {
    case 501:
      return migrationActionOutcomeTemplate("not_supported");
    case 409:
      return { ...migrationActionOutcomeTemplate("not_available"), status: dataMigrationMockStatus() };
    case 404:
      return { ...migrationActionOutcomeTemplate("no_such_category"), status: dataMigrationMockStatus() };
    case 400:
      return { ...migrationActionOutcomeTemplate("invalid_copies_from"), status: dataMigrationMockStatus() };
    default:
      return {};
  }
}

function applyCopyRangeLock(phase: MigrationPhase, category: MigrationCategoryStatus) {
  const range = category.copy_range;
  if (!range) {
    return;
  }

  const lock = copyRangeLock(phase, category);
  if (lock) {
    range.changeable = false;
    range.lock_reason = lock;
  } else {
    range.changeable = true;
    delete range.lock_reason;
  }

  if (lock && !category.available_actions?.includes("start")) {
    delete range.earliest;
    delete range.latest;
  }
}

function copyRangeLock(phase: MigrationPhase, category: MigrationCategoryStatus): MigrationCopiesFromLock | null {
  if (phase === "finished") {
    return "copyFinished";
  }
  if (phase === "cancelling") {
    return "copyCancelling";
  }
  if (!hasRow(category)) {
    return "categoryNotStarted";
  }
  if (category.stored_state === "abandoned") {
    return "categoryAbandoned";
  }
  if (category.operator_state === "failed" && nonRetryableCategoryIds.has(category.category_id)) {
    return "categoryFailed";
  }
  return null;
}

function defaultCopyRange(storedState: MigrationStoredState | null): MigrationCopyRange {
  const range: MigrationCopyRange = { changeable: true, earliest: defaultEarliest, latest: defaultLatest, accepts_no_lower_bound: false };
  if (storedState === null) {
    return { ...range, changeable: false, lock_reason: "categoryNotStarted" };
  }
  if (storedState === "notStarted") {
    return { ...range, lower_bound: "date", copies_from: defaultEarliest };
  }
  return { ...range, lower_bound: "date", copies_from: defaultEarliest, copied_back_to: storedState === "complete" ? "2026-11-04T00:00:20Z" : "2026-11-15T09:27:51Z" };
}

function operatorStateFor(storedState: MigrationStoredState | null): MigrationOperatorState {
  switch (storedState) {
    case null:
      return "notStarted";
    case "paused":
      return "paused";
    case "complete":
      return "done";
    case "completeWithErrors":
    case "halted":
      return "failed";
    case "abandoned":
      return "abandoned";
    default:
      return "copying";
  }
}

function settle(category: MigrationCategoryStatus, now: string) {
  category.stored_state = "complete";
  category.operator_state = "done";
  category.settled_at = now;
  category.last_progress_at = now;
  category.version += 1;
  delete category.rows_per_second;
}

function withoutSourceTotals(status: MigrationStatusResponse) {
  for (const category of status.categories) {
    delete category.source_total;
  }
  return status;
}

function dropRates(status: MigrationStatusResponse) {
  for (const category of status.categories) {
    delete category.rows_per_second;
  }
}

function findCategory(status: MigrationStatusResponse, categoryId: string) {
  const category = status.categories.find((row) => row.category_id === categoryId);
  if (!category) {
    throw new Error(`The mocked migration status has no category ${categoryId}`);
  }
  return category;
}

function isCopierStopped(status: MigrationStatusResponse) {
  return status.copier.run_state === "stopped";
}

function isOptional(category: MigrationCategoryStatus) {
  return category.kind === "optional";
}

function hasRow(category: MigrationCategoryStatus) {
  return category.stored_state !== undefined && category.stored_state !== null;
}

function isQueued(category: MigrationCategoryStatus) {
  return category.operator_state === "copying" || category.operator_state === "waiting";
}

function isFinished(category: MigrationCategoryStatus) {
  return category.operator_state === "done" || category.operator_state === "abandoned";
}

function pascal(value: string) {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function countStates(categories: MigrationCategoryStatus[]): MigrationCategoryCounts {
  return {
    total: categories.length,
    done: categories.filter((category) => category.operator_state === "done").length,
    abandoned: categories.filter((category) => category.operator_state === "abandoned").length,
    failed: categories.filter((category) => category.operator_state === "failed").length,
    copying: categories.filter((category) => category.operator_state === "copying").length,
  };
}

function sum(categories: MigrationCategoryStatus[], value: (category: MigrationCategoryStatus) => number) {
  return categories.reduce((total, category) => total + value(category), 0);
}

function withoutNulls<T extends object>(value: T): T {
  return Object.fromEntries(Object.entries(value).filter(([, entry]) => entry !== null && entry !== undefined)) as T;
}
