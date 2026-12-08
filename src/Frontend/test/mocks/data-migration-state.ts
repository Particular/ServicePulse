import { processedCount, type MigrationAction, type MigrationCategoryStatus, type MigrationCopiesFromOutcome, type MigrationCopyRange, type MigrationStatusResponse } from "@/resources/DataMigration";
import {
  applyCategoryAction,
  applyCopiesFromChange,
  applyMigrationAcknowledge,
  applyMigrationCancel,
  completeMigrationCancel,
  createMigrationStatusFor,
  recomputeMigrationStatus,
  removeMigrationCategoryRetention,
  settleMigrationCategory,
  toWholeSecond,
  type DataMigrationStatusScenario,
} from "../preconditions/dataMigration";
import type { MockEndpointDynamicOptions } from "../driver";

export type DataMigrationMockScenarioName = DataMigrationStatusScenario | "not-supported" | "older-service-control" | "forbidden";

export interface DataMigrationMockActionResult {
  status: number;
  outcome?: string;
  reason?: string;
}

export type DataMigrationMockCopiesFromResult = { status: number; outcome?: MigrationCopiesFromOutcome; reason?: string } | { networkError: true };

export interface DataMigrationMockState {
  scenario: DataMigrationMockScenarioName;
  status: MigrationStatusResponse;
  actionResults: Partial<Record<MigrationAction, DataMigrationMockActionResult>>;
  copiesFromResult: DataMigrationMockCopiesFromResult | null;
}

export type DataMigrationMockResponse = MockEndpointDynamicOptions & { status: number };

declare global {
  interface Window {
    __dataMigration?: {
      getState: () => DataMigrationMockState;
      reset: () => DataMigrationMockState;
      setScenario: (name: DataMigrationMockScenarioName) => DataMigrationMockState;
      setCategory: (categoryId: string, patch: Partial<MigrationCategoryStatus>) => DataMigrationMockState;
      setSourceTotal: (categoryId: string, total: number | null) => DataMigrationMockState;
      setActionResult: (action: MigrationAction, result: DataMigrationMockActionResult | null) => DataMigrationMockState;
      advance: () => DataMigrationMockState;
      setCopyRange: (categoryId: string, range: Partial<MigrationCopyRange> | null) => DataMigrationMockState;
      setCopiedBackTo: (categoryId: string, iso: string) => DataMigrationMockState;
      setCopiesFromResult: (result: DataMigrationMockCopiesFromResult | null) => DataMigrationMockState;
      settle: (categoryId: string) => DataMigrationMockState;
      removeRetention: (categoryId?: string) => DataMigrationMockState;
    };
  }
}

const defaultScenario: DataMigrationMockScenarioName = "copying";

let state = createState(defaultScenario);

export function installDataMigrationDevControls() {
  window.__dataMigration = {
    getState: () => structuredClone(state),
    reset: () => update(() => (state = createState(defaultScenario))),
    setScenario: (name) => update(() => (state = createState(name))),
    setCategory: (categoryId, patch) =>
      update(() => {
        Object.assign(category(categoryId), patch);
        recomputeMigrationStatus(state.status);
      }),
    setSourceTotal: (categoryId, total) =>
      update(() => {
        const row = category(categoryId);
        if (total === null) {
          delete row.source_total;
        } else {
          row.source_total = total;
        }
        recomputeMigrationStatus(state.status);
      }),
    setActionResult: (action, result) =>
      update(() => {
        if (result === null) {
          delete state.actionResults[action];
        } else {
          state.actionResults[action] = result;
        }
      }),
    advance: () => update(() => advance(state.status, now())),
    setCopyRange: (categoryId, range) =>
      update(() => {
        const row = category(categoryId);
        if (range === null) {
          delete row.copy_range;
        } else {
          row.copy_range = { changeable: true, accepts_no_lower_bound: false, ...row.copy_range, ...range };
        }
      }),
    setCopiedBackTo: (categoryId, iso) =>
      update(() => {
        const range = category(categoryId).copy_range;
        if (range) {
          range.copied_back_to = toWholeSecond(iso);
        }
      }),
    setCopiesFromResult: (result) => update(() => (state.copiesFromResult = result)),
    settle: (categoryId) => update(() => settleMigrationCategory(state.status, categoryId, now())),
    removeRetention: (categoryId) => update(() => removeMigrationCategoryRetention(state.status, categoryId)),
  };
}

export function respondToDataMigrationStatus(): DataMigrationMockResponse {
  switch (state.scenario) {
    case "not-supported":
      return { status: 501, body: { outcome: "notSupported", reason: "The currently configured storage has no migration checkpoint store, so there is no background copy to control." } };
    case "older-service-control":
      return { status: 404, body: null };
    case "forbidden":
      return { status: 403, body: { error: "Forbidden", message: "You do not have permission to perform this action." } };
    default:
      return { status: 200, body: structuredClone(state.status) };
  }
}

export function respondToDataMigrationAction(action: MigrationAction, categoryId: string | null, copiesFrom: string | null = null): DataMigrationMockResponse {
  const override = state.actionResults[action];
  if (override) {
    return { status: override.status, body: { outcome: override.outcome, reason: override.reason, status: structuredClone(state.status) } };
  }

  const result = action === "acknowledge" ? applyMigrationAcknowledge(state.status) : action === "cancel" || categoryId === null ? applyMigrationCancel(state.status, now()) : applyCategoryAction(state.status, categoryId, action, now(), copiesFrom);
  return { status: result.httpStatus, body: result.body };
}

export function respondToDataMigrationCopiesFrom(categoryId: string, copiesFrom: string | null): DataMigrationMockResponse {
  const override = state.copiesFromResult;
  if (override && "networkError" in override) {
    return { status: 0, body: null, networkError: true };
  }
  if (override) {
    return { status: override.status, body: { outcome: override.outcome, reason: override.reason, status: structuredClone(state.status) } };
  }

  const result = applyCopiesFromChange(state.status, categoryId, copiesFrom, now());
  return { status: result.httpStatus, body: result.body };
}

function createState(scenario: DataMigrationMockScenarioName): DataMigrationMockState {
  const isHttpOnly = scenario === "not-supported" || scenario === "older-service-control" || scenario === "forbidden";
  return {
    scenario,
    status: createMigrationStatusFor(isHttpOnly ? "none" : scenario),
    actionResults: {},
    copiesFromResult: null,
  };
}

function update(change: () => unknown) {
  change();
  return structuredClone(state);
}

function category(categoryId: string) {
  const row = state.status.categories.find((candidate) => candidate.category_id === categoryId);
  if (!row) {
    throw new Error(`The mocked migration status has no category ${categoryId}`);
  }
  return row;
}

function now() {
  return toWholeSecond(new Date().toISOString());
}

function advance(status: MigrationStatusResponse, at: string) {
  if (status.phase === "cancelling") {
    completeMigrationCancel(status, at);
    return;
  }
  if (status.phase !== "copying") {
    return;
  }

  const row =
    status.categories.find((candidate) => candidate.category_id === status.copier.current_category_id) ??
    status.categories.find((candidate) => candidate.kind === "optional" && candidate.copyable && (candidate.operator_state === "copying" || candidate.operator_state === "waiting"));
  if (!row) {
    return;
  }

  status.copier = { run_state: "running", current_category_id: row.category_id, started_at: status.copier.started_at ?? at, has_error: false };
  if (row.stored_state === "notStarted") {
    row.stored_state = "inProgress";
    row.started_at = row.started_at ?? at;
  }

  const total = row.source_total;
  const step = typeof total === "number" ? Math.max(1, Math.min(Math.ceil(total / 10), total - processedCount(row))) : 10000;
  row.copied_count += step;
  row.rows_per_second = row.rows_per_second ?? 30.1;
  row.last_progress_at = at;
  row.version += 1;
  moveCursorBack(status, row);

  if (typeof total === "number" && processedCount(row) >= total) {
    settleMigrationCategory(status, row.category_id, at);
    return;
  }
  recomputeMigrationStatus(status);
}

function moveCursorBack(status: MigrationStatusResponse, row: MigrationCategoryStatus) {
  const range = row.copy_range;
  const newest = status.host_opened_at;
  if (!range?.copies_from || !newest || typeof row.source_total !== "number" || row.source_total <= 0) {
    return;
  }

  const fraction = Math.min(1, processedCount(row) / row.source_total);
  const span = Date.parse(newest) - Date.parse(range.copies_from);
  range.copied_back_to = toWholeSecond(new Date(Date.parse(newest) - span * fraction).toISOString());
}
