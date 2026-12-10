import dayjs from "@/utils/dayjs";
import type { StateBadgeVariant } from "@/components/StateBadge.vue";
import type { NormalizedMigrationCategory } from "@/resources/DataMigration";

const skipReasonLabels: Record<string, string> = {
  bodyUnreadable: "Message body could not be read",
  pastRetention: "Past the retention period",
  requiredValueMissing: "A required field is empty",
  blankGroupComment: "Empty group comment",
  sourceStorageCheck: "RavenDB storage check result",
  unparseableUniqueMessageId: "Message ID is in an unexpected format",
  noProcessingAttempts: "No processing attempts recorded",
  valueTooLong: "Value too long",
  malformedValue: "Value is in an unexpected format",
  bodyMissing: "Message body missing",
  unknown: "Reason unknown to this version",
};

const operatorStateLabels: Record<string, string> = {
  notStarted: "Not started",
  copying: "Copying",
  waiting: "Waiting",
  paused: "Paused",
  done: "Done",
  failed: "Failed",
  abandoned: "Abandoned",
};

export const errorRecordedText = "An error was recorded. Details are in the ServiceControl log.";
export const stoppedCopierAdvice = "Resume the category to try again, or cancel the remaining migration.";
export const pausedRetentionWarning = "RavenDB keeps deleting data older than its retention while a category is paused; whatever expires before the copy reaches it is not copied.";

export function skipReasonLabel(reason: string) {
  return Object.hasOwn(skipReasonLabels, reason) ? skipReasonLabels[reason] : reason;
}

export function joinNames(names: string[]) {
  if (names.length <= 1) {
    return names.join("");
  }
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

export function failedSentence(names: string[], canRetry: boolean) {
  const plural = names.length > 1;
  return `${joinNames(names)} ${plural ? "are" : "is"} Failed. ${canRetry ? "Retry or abandon" : "Abandon"} ${plural ? "them" : "it"}, or cancel the remaining migration.`;
}

export function failedWhileCopyingSentence(names: string[], canRetry: boolean) {
  return `${failedSentence(names, canRetry)} ServiceControl keeps copying the other categories in the background.`;
}

export function pausedSentence(names: string[]) {
  return `${joinNames(names)} ${names.length > 1 ? "are" : "is"} paused. ${pausedRetentionWarning}`;
}

export function notStartedSentence(notStarted: number, total: number) {
  return `${notStarted} of ${total} data categories ${notStarted === 1 ? "is" : "are"} not started. Start or abandon ${notStarted === 1 ? "it" : "them"} on the data migration page.`;
}

export function notCopyableText(category: Pick<NormalizedMigrationCategory, "copyable" | "operator_state">) {
  if (category.copyable) {
    return null;
  }
  switch (category.operator_state) {
    case "notStarted":
      return "This version of ServiceControl cannot copy this category, so it cannot be started.";
    case "copying":
    case "waiting":
    case "paused":
      return "This version of ServiceControl cannot copy this category, so it waits for a version that can.";
    default:
      return null;
  }
}

export function waitsForText(predecessorLabel: string, predecessorState: NormalizedMigrationCategory["operator_state"]) {
  switch (predecessorState) {
    case "paused":
      return `Waits for ${predecessorLabel}, which is paused. Resume or abandon ${predecessorLabel} to copy this category.`;
    case "failed":
      return `Waits for ${predecessorLabel}, which is Failed. Retry or abandon ${predecessorLabel} to copy this category.`;
    case "notStarted":
      return `Waits for ${predecessorLabel}, which has not started. Start or abandon ${predecessorLabel} to copy this category.`;
    default:
      return null;
  }
}

export function timeLeftText(seconds: number) {
  return seconds < 60 ? "Less than a minute left" : `About ${dayjs.duration(Math.round(seconds) * 1000).humanize()} left`;
}

export function categoryBadge(category: Pick<NormalizedMigrationCategory, "operator_state">): { variant: StateBadgeVariant; label: string } {
  if (Object.hasOwn(operatorStateLabels, category.operator_state)) {
    return { variant: category.operator_state, label: operatorStateLabels[category.operator_state] };
  }
  return { variant: "notStarted", label: category.operator_state };
}
