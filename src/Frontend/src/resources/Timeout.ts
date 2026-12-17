// Types for the saga timeout management API (GET /api/timeouts and related routes).
// ServiceControl omits null fields, so the saga and timing fields can be missing. "forgotten" is excluded from the All list and can appear on the details page.
export type TimeoutStatus = "pending" | "overdue" | "failed" | "canceled" | "triggered" | "sagaCompleted" | "forgotten";
export type TimeoutListStatus = "pending" | "overdue" | "failed" | "all";

export interface TimeoutPayload {
  contentType: string;
  // base64
  bytes: string;
}

export interface TimeoutPendingOperation {
  operationId: string;
  kind: "reschedule" | "cancel" | "trigger";
  requestedUtc: string;
}

export interface TimeoutItem {
  timeoutId: string;
  version: number;
  status: TimeoutStatus;
  endpointName: string;
  sagaType?: string;
  sagaId?: string;
  timeoutType?: string;
  dueUtc?: string;
  requestedUtc?: string;
  lastChangedUtc: string;
  canManage: boolean;
  cannotManageReason?: string;
  pendingOperation?: TimeoutPendingOperation;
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
