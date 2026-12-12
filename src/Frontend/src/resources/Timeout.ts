// Types for the saga timeout management API (GET /api/timeouts and related routes).
export type TimeoutStatus = "pending" | "overdue" | "failed";
export type TimeoutListStatus = TimeoutStatus | "all";

export interface TimeoutPayload {
  contentType: string;
  // base64
  bytes: string;
}

export interface TimeoutPendingOperation {
  operationId: string;
}

export interface TimeoutItem {
  timeoutId: string;
  version: number;
  status: TimeoutStatus;
  endpointName: string;
  sagaType: string;
  sagaId: string;
  timeoutType: string;
  dueUtc: string;
  requestedUtc: string;
  lastChangedUtc: string;
  canManage: boolean;
  // The wire shape is an operation ID string or an object that carries it; the store normalizes it.
  pendingOperation?: string | TimeoutPendingOperation | null;
}

export interface TimeoutDetails extends TimeoutItem {
  payload?: TimeoutPayload | null;
  correlationValue?: string | null;
  controlQueue?: string | null;
  endpointProtocol?: string | null;
}

export interface TimeoutHistoryEntry {
  eventType: string;
  version: number;
  sentUtc: string;
  dueUtc?: string | null;
  operationId?: string | null;
  reason?: string | null;
}

export interface TimeoutGroup {
  name: string;
  count: number;
}

export type TimeoutGroupBy = "endpoint" | "sagaType";

export type TimeoutOperationStatus = "pending" | "succeeded" | "rejected";

export interface TimeoutOperation {
  status: TimeoutOperationStatus;
  reason?: string | null;
}

export interface TimeoutProtocols {
  protocols: { name: string; versions: string[] }[];
}

export interface TimeoutFilters {
  endpoint: string;
  sagaType: string;
  timeoutType: string;
}

export function pendingOperationId(item: { pendingOperation?: string | TimeoutPendingOperation | null }): string | undefined {
  const op = item.pendingOperation;
  if (!op) return undefined;
  return typeof op === "string" ? op : op.operationId;
}
