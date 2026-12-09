import { TYPE } from "vue-toastification";
import { useShowToast } from "@/composables/toast";
import type { MigrationActionResult } from "@/resources/DataMigration";

export function showActionFailure(title: string, result: Exclude<MigrationActionResult, { ok: true }>) {
  // A 403 carries no reason because authFetch already shows the Forbidden toast
  if (result.reason === null) {
    return;
  }
  useShowToast(result.status === 409 ? TYPE.INFO : TYPE.ERROR, title, result.reason);
}
