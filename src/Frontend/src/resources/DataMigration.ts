export type MigrationPhase = "none" | "notStarted" | "waiting" | "copying" | "paused" | "cancelling" | "failed" | "finished";
export type MigrationPhaseKind = MigrationPhase | "copierStopped" | "failedWhileCopying";
export type MigrationCopierRunState = "idle" | "running" | "stopping" | "stopped";
export type MigrationAction = "start" | "pause" | "resume" | "retry" | "abandon" | "cancel" | "acknowledge";
export type MigrationCategoryAction = Exclude<MigrationAction, "cancel" | "acknowledge">;
export type MigrationCategoryKind = "required" | "optional";
export type MigrationOperatorState = "notStarted" | "copying" | "waiting" | "paused" | "done" | "failed" | "abandoned";
export type MigrationStoredState = "notStarted" | "inProgress" | "complete" | "completeWithErrors" | "halted" | "abandoned" | "blocked" | "paused";
export type MigrationSeverity = "warning" | "info" | "none";
export type MigrationLowerBound = "date" | "none";
export type MigrationCopiesFromLock = "copyFinished" | "copyCancelling" | "categoryNotStarted" | "categoryAbandoned" | "categoryFailed";
export type MigrationActionOutcome = "accepted" | "notAvailable" | "noSuchCategory" | "invalidCopiesFrom" | "copyStillStopping" | "checkpointConflict" | "notSupported";
export type MigrationCopiesFromOutcome =
  "changed" | "unchanged" | "invalidCopiesFrom" | "noSuchCategory" | "copyFinished" | "copyCancelling" | "categoryNotStarted" | "categoryAbandoned" | "categoryFailed" | "copyStillStopping" | "checkpointConflict" | "notSupported";

export interface MigrationCopierStatus {
  run_state: MigrationCopierRunState;
  current_category_id?: string | null;
  started_at?: string | null;
  stopped_at?: string | null;
  has_error: boolean;
  last_error?: string | null;
}

export interface MigrationCategoryCounts {
  total: number;
  done: number;
  abandoned: number;
  failed: number;
  copying: number;
}

export interface MigrationOptionalCategoryCounts extends MigrationCategoryCounts {
  not_started: number;
  paused: number;
  waiting?: number;
  copied_count: number;
  skipped_count: number;
  already_present_count: number;
}

export interface MigrationSkipReason {
  reason: string;
  count: number;
  benign: boolean;
  permanent: boolean;
}

export interface MigrationCopyRange {
  lower_bound?: MigrationLowerBound | string | null;
  copies_from?: string | null;
  copied_back_to?: string | null;
  changeable: boolean;
  lock_reason?: MigrationCopiesFromLock | string | null;
  earliest?: string | null;
  latest?: string | null;
  accepts_no_lower_bound: boolean;
}

export interface MigrationCategoryStatus {
  category_id: string;
  kind?: MigrationCategoryKind | null;
  order?: number | null;
  must_follow?: string | null;
  operator_state: MigrationOperatorState;
  stored_state?: MigrationStoredState | null;
  copyable: boolean;
  copied_count: number;
  skipped_count: number;
  already_present_count: number;
  source_total?: number | null;
  rows_per_second?: number | null;
  skip_reasons?: MigrationSkipReason[] | null;
  started_at?: string | null;
  last_progress_at?: string | null;
  settled_at?: string | null;
  has_error: boolean;
  last_error?: string | null;
  copy_range?: MigrationCopyRange | null;
  available_actions?: MigrationAction[] | null;
  version: number;
}

export interface MigrationStatusResponse {
  phase: MigrationPhase;
  cancel_requested_at?: string | null;
  host_opened_at?: string | null;
  copier: MigrationCopierStatus;
  required: MigrationCategoryCounts;
  optional: MigrationOptionalCategoryCounts;
  available_actions: MigrationAction[];
  categories: MigrationCategoryStatus[];
}

export interface MigrationActionResponse {
  outcome: MigrationActionOutcome;
  reason?: string | null;
  status?: MigrationStatusResponse | null;
}

export interface MigrationCopiesFromResponse {
  outcome: MigrationCopiesFromOutcome;
  reason?: string | null;
  status?: MigrationStatusResponse | null;
}

export interface MigrationStartRequest {
  copies_from: string | null;
}

export interface ChangeCopiesFromRequest {
  copies_from: string | null;
}

export type ChangeCopiesFromResult = { ok: true; outcome: "changed" | "unchanged" } | { ok: false; status: number | null; reason: string; outcomeUnknown: boolean };
export type MigrationActionResult = { ok: true } | { ok: false; status: number | null; reason: string | null };

type Present<T> = { [K in keyof T]-?: T[K] };

export type NormalizedMigrationCopier = Present<MigrationCopierStatus>;
export type NormalizedMigrationCopyRange = Present<MigrationCopyRange>;
export type NormalizedMigrationCategory = Omit<Present<MigrationCategoryStatus>, "copy_range" | "skip_reasons" | "available_actions"> & {
  copy_range: NormalizedMigrationCopyRange | null;
  skip_reasons: MigrationSkipReason[];
  available_actions: MigrationAction[];
};
export type NormalizedMigrationStatus = Omit<Present<MigrationStatusResponse>, "copier" | "optional" | "categories"> & {
  copier: NormalizedMigrationCopier;
  optional: Present<MigrationOptionalCategoryCounts>;
  categories: NormalizedMigrationCategory[];
};

const unreadableMigrationStatusText = "ServiceControl returned a migration status that this version of ServicePulse cannot read.";

export function normalizeMigrationStatus(response: MigrationStatusResponse): NormalizedMigrationStatus {
  if (!response || typeof response !== "object" || typeof response.phase !== "string" || !response.copier || !response.optional) {
    throw new Error(unreadableMigrationStatusText);
  }

  return {
    phase: response.phase,
    cancel_requested_at: response.cancel_requested_at ?? null,
    host_opened_at: response.host_opened_at ?? null,
    copier: {
      run_state: response.copier.run_state,
      current_category_id: response.copier.current_category_id ?? null,
      started_at: response.copier.started_at ?? null,
      stopped_at: response.copier.stopped_at ?? null,
      has_error: response.copier.has_error,
      last_error: response.copier.last_error ?? null,
    },
    required: { ...response.required },
    optional: { ...response.optional, waiting: response.optional.waiting ?? 0 },
    available_actions: [...(response.available_actions ?? [])],
    categories: (response.categories ?? []).map(normalizeMigrationCategory),
  };
}

function normalizeMigrationCategory(category: MigrationCategoryStatus): NormalizedMigrationCategory {
  return {
    category_id: category.category_id,
    kind: category.kind ?? null,
    order: category.order ?? null,
    must_follow: category.must_follow ?? null,
    operator_state: category.operator_state,
    stored_state: category.stored_state ?? null,
    copyable: category.copyable,
    copied_count: category.copied_count,
    skipped_count: category.skipped_count,
    already_present_count: category.already_present_count,
    source_total: category.source_total ?? null,
    rows_per_second: category.rows_per_second ?? null,
    skip_reasons: (category.skip_reasons ?? []).map((reason) => ({ ...reason })),
    started_at: category.started_at ?? null,
    last_progress_at: category.last_progress_at ?? null,
    settled_at: category.settled_at ?? null,
    has_error: category.has_error,
    last_error: category.last_error ?? null,
    copy_range: category.copy_range ? normalizeMigrationCopyRange(category.copy_range) : null,
    available_actions: [...(category.available_actions ?? [])],
    version: category.version,
  };
}

function normalizeMigrationCopyRange(range: MigrationCopyRange): NormalizedMigrationCopyRange {
  return {
    lower_bound: range.lower_bound ?? null,
    copies_from: range.copies_from ?? null,
    copied_back_to: range.copied_back_to ?? null,
    changeable: range.changeable,
    lock_reason: range.lock_reason ?? null,
    earliest: range.earliest ?? null,
    latest: range.latest ?? null,
    accepts_no_lower_bound: range.accepts_no_lower_bound,
  };
}

export function processedCount(category: Pick<MigrationCategoryStatus, "copied_count" | "skipped_count" | "already_present_count">) {
  return category.copied_count + category.skipped_count + category.already_present_count;
}

export function categoryPercent(category: Pick<NormalizedMigrationCategory, "operator_state" | "source_total" | "copied_count" | "skipped_count" | "already_present_count">) {
  const total = category.source_total;
  if (typeof total !== "number" || total <= 0) {
    return undefined;
  }

  return category.operator_state === "done" ? 100 : Math.min(100, Math.floor((processedCount(category) / total) * 100));
}

export const categoryLabels: Record<string, string> = {
  KnownEndpoints: "Endpoints",
  EndpointSettings: "Endpoint settings",
  MessageRedirects: "Message redirects",
  Subscriptions: "Integration event subscriptions",
  NotificationSettings: "Notification settings",
  TrialEndDate: "Trial end date",
  RetryOperations: "Retry requests",
  LicensingEndpoints: "Usage report: endpoints",
  LicensingThroughput: "Usage report: throughput history",
  LicensingReportMasks: "Usage report: masked words",
  LicensedEndpointDetails: "Usage report: endpoint details",
  RecentAndRetriedFailedMessages: "Recent and retried failed messages",
  UnresolvedFailedMessages: "Unresolved failed messages",
  PendingIntegrationEvents: "Integration events not yet sent",
  CustomChecks: "Custom checks",
  FailedErrorImports: "Error queue messages that failed to import",
  GroupComments: "Group comments",
  EventLog: "Event log",
  ArchivedAndResolvedFailedMessages: "Archived and resolved failed messages",
};

export function categoryLabel(categoryId: string) {
  return Object.hasOwn(categoryLabels, categoryId) ? categoryLabels[categoryId] : categoryId;
}
