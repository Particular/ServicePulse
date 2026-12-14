import type { MigrationActionResponse, MigrationCopiesFromResponse, MigrationStatusResponse } from "@/resources/DataMigration";
import none from "./data-migration-contract/None.json";
import notStarted from "./data-migration-contract/NotStarted.json";
import waiting from "./data-migration-contract/Waiting.json";
import copying from "./data-migration-contract/Copying.json";
import paused from "./data-migration-contract/Paused.json";
import cancelling from "./data-migration-contract/Cancelling.json";
import failedManage from "./data-migration-contract/Failed.manage.json";
import failedReader from "./data-migration-contract/Failed.reader.json";
import stoppedManage from "./data-migration-contract/Stopped.manage.json";
import stoppedReader from "./data-migration-contract/Stopped.reader.json";
import finished from "./data-migration-contract/Finished.json";
import actionOutcomes from "./data-migration-contract/ActionOutcomes.json";
import copiesFromOutcomes from "./data-migration-contract/CopiesFromOutcomes.json";

// The JSON files are ServiceControl's MigrationApiContractApprovals.*.approved.txt files, copied byte for byte
export type MigrationStatusTemplateName = "none" | "notStarted" | "waiting" | "copying" | "paused" | "cancelling" | "failed.manage" | "failed.reader" | "stopped.manage" | "stopped.reader" | "finished";
export type MigrationActionOutcomeTemplateName = keyof typeof actionOutcomes;
export type MigrationCopiesFromOutcomeTemplateName = keyof typeof copiesFromOutcomes;

const statusTemplates: Record<MigrationStatusTemplateName, MigrationStatusResponse> = {
  none: none as MigrationStatusResponse,
  notStarted: notStarted as MigrationStatusResponse,
  waiting: waiting as MigrationStatusResponse,
  copying: copying as MigrationStatusResponse,
  paused: paused as MigrationStatusResponse,
  cancelling: cancelling as MigrationStatusResponse,
  "failed.manage": failedManage as MigrationStatusResponse,
  "failed.reader": failedReader as MigrationStatusResponse,
  "stopped.manage": stoppedManage as MigrationStatusResponse,
  "stopped.reader": stoppedReader as MigrationStatusResponse,
  finished: finished as MigrationStatusResponse,
};

export function migrationStatusTemplate(name: MigrationStatusTemplateName): MigrationStatusResponse {
  return structuredClone(statusTemplates[name]);
}

export function migrationActionOutcomeTemplate(name: MigrationActionOutcomeTemplateName): MigrationActionResponse {
  return structuredClone(actionOutcomes[name]) as MigrationActionResponse;
}

export function migrationCopiesFromOutcomeTemplate(name: MigrationCopiesFromOutcomeTemplateName): MigrationCopiesFromResponse {
  return structuredClone(copiesFromOutcomes[name]) as MigrationCopiesFromResponse;
}
