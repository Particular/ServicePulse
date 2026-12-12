import type { TimeoutStatus } from "@/resources/Timeout";

// "Sales.Sagas.OrderPolicy, Sales" becomes "OrderPolicy"; nested types ("Outer+Inner") keep the inner name.
export function shortTypeName(typeName: string): string {
  const withoutAssembly = typeName.split(",")[0].trim();
  const afterNamespace = withoutAssembly.substring(withoutAssembly.lastIndexOf(".") + 1);
  return afterNamespace.substring(afterNamespace.lastIndexOf("+") + 1);
}

export const statusText: Record<TimeoutStatus, string> = {
  pending: "Pending",
  overdue: "Overdue",
  failed: "Failed",
};

export const statusTooltip: Record<TimeoutStatus, string> = {
  pending: "The timeout is due in the future",
  overdue: "The timeout is past its due time and has not fired",
  failed: "The timeout message failed and is in the error store",
};

export const statusLabelType: Record<TimeoutStatus, "info" | "warning" | "important"> = {
  pending: "info",
  overdue: "warning",
  failed: "important",
};
