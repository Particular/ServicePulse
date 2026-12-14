import { toast } from "@/composables/toast";
import type { MigrationActionResult } from "@/resources/DataMigration";

export function showActionFailure(title: string, result: Exclude<MigrationActionResult, { ok: true }>) {
  // A 403 carries no reason because authFetch already shows the Forbidden toast
  if (result.reason === null) {
    return;
  }
  const show = result.status === 409 ? toast.info : toast.error;
  show(result.reason, { title });
}
