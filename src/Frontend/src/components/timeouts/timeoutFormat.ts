import type { TimeoutStatus } from "@/resources/Timeout";

// "Sales.Sagas.OrderPolicy, Sales" becomes "OrderPolicy"; nested types ("Outer+Inner") keep the inner name.
export function shortTypeName(typeName: string): string {
  const withoutAssembly = typeName.split(",")[0].trim();
  const afterNamespace = withoutAssembly.substring(withoutAssembly.lastIndexOf(".") + 1);
  return afterNamespace.substring(afterNamespace.lastIndexOf("+") + 1);
}

export const placeholders = {
  sagaType: "Unknown saga type",
  sagaId: "Unknown saga instance",
  timeoutType: "Unknown timeout type",
  date: "Not reported",
};

export const sagaName = (sagaType: string | undefined) => (sagaType ? shortTypeName(sagaType) : placeholders.sagaType);

// Names the timeout in dialog text, which reads "ServiceControl will stop showing <name>".
export function timeoutName(timeout: { timeoutType?: string; sagaType?: string }): string {
  if (timeout.timeoutType && timeout.sagaType) return `${timeout.timeoutType} of ${shortTypeName(timeout.sagaType)}`;
  return timeout.timeoutType ?? "this timeout";
}

export const statusText: Record<TimeoutStatus, string> = {
  pending: "Pending",
  overdue: "Overdue",
  failed: "Failed",
  canceled: "Canceled",
  triggered: "Triggered",
  sagaCompleted: "Saga completed",
  forgotten: "Forgotten",
};

export const statusTooltip: Record<TimeoutStatus, string> = {
  pending: "The timeout is due in the future",
  overdue: "The timeout is past its due time and has not fired",
  failed: "The timeout message failed and is in the error store",
  canceled: "The timeout was canceled and will not fire",
  triggered: "The timeout fired",
  sagaCompleted: "The saga completed, so the timeout will not fire",
  forgotten: "An operator removed the timeout from ServiceControl. The endpoint was not told",
};

export const statusLabelType: Record<TimeoutStatus, "info" | "warning" | "important"> = {
  pending: "info",
  overdue: "warning",
  failed: "important",
  canceled: "info",
  triggered: "info",
  sagaCompleted: "info",
  forgotten: "info",
};
