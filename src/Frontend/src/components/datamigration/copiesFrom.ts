import dayjs from "@/utils/dayjs";
import type { TimestampZone } from "@/composables/timestampZone";
import { formatCopiesFrom, formatDay } from "@/composables/migrationDateFormat";
import type { NormalizedMigrationCategory, NormalizedMigrationCopyRange } from "@/resources/DataMigration";

export type CopiesFromMode = "date" | "none";
export type TextPart = string | { iso: string; text: string };
export type CategoryWithCopyRange = NormalizedMigrationCategory & { copy_range: NormalizedMigrationCopyRange };

export interface CopiesFromChoice {
  mode: CopiesFromMode;
  day: string;
}

export interface CopiesFromDraftInput {
  category: CategoryWithCopyRange;
  choice: CopiesFromChoice;
  edited: boolean;
  zone: TimestampZone;
  isLastOutstanding: boolean;
}

export interface CopiesFromDraft {
  unchanged: boolean;
  error: string | null;
  instant: string | null;
  clamped: boolean;
  finishesMigration: boolean;
}

export const readersSentence = "Only administrators can change this date.";
export const rangeArrow = " → ";

export function zoneLabel(zone: TimestampZone) {
  return zone === "utc" ? "UTC" : "local time";
}

export function dayOf(iso: string, zone: TimestampZone) {
  return (zone === "utc" ? dayjs.utc(iso) : dayjs(iso)).format("YYYY-MM-DD");
}

export function startOfDay(day: string, zone: TimestampZone) {
  const start = zone === "utc" ? dayjs.utc(day) : dayjs(day).startOf("day");
  return toIsoSeconds(start.valueOf());
}

export function instantToSend(day: string, zone: TimestampZone, earliest: string | null) {
  const start = startOfDay(day, zone);
  if (earliest && Date.parse(start) < Date.parse(earliest)) {
    return { instant: earliest, clamped: true };
  }
  return { instant: start, clamped: false };
}

export function compareDays(picked: string | null, stored: string | null): "earlier" | "later" | "same" {
  if (picked === stored) {
    return "same";
  }
  if (picked === null) {
    return "earlier";
  }
  if (stored === null) {
    return "later";
  }
  return picked < stored ? "earlier" : "later";
}

export function validateDay(day: string, minDay: string | null, maxDay: string | null) {
  if (!day) {
    return "Enter a date.";
  }
  if (minDay && day < minDay) {
    return `Pick ${formatDay(minDay)} or later.`;
  }
  if (maxDay && day > maxDay) {
    return `Pick ${formatDay(maxDay)} or earlier.`;
  }
  return null;
}

export function storedMode(range: NormalizedMigrationCopyRange): CopiesFromMode {
  return range.lower_bound === "none" ? "none" : "date";
}

export function storedDay(range: NormalizedMigrationCopyRange, zone: TimestampZone) {
  return range.lower_bound === "date" && range.copies_from ? dayOf(range.copies_from, zone) : null;
}

export function boundKey(range: NormalizedMigrationCopyRange) {
  return `${range.lower_bound}|${range.copies_from ?? ""}`;
}

export function partsText(parts: TextPart[]) {
  return parts.map((part) => (typeof part === "string" ? part : part.text)).join("");
}

export function copiesFromParts(range: NormalizedMigrationCopyRange, zone: TimestampZone): TextPart[] {
  switch (range.lower_bound) {
    case null:
      return range.earliest ? ["Chosen when it starts (default ", timePart(range.earliest, zone), ")"] : ["Chosen when it starts"];
    case "none":
      return ["All data"];
    default:
      return range.copies_from ? ["Today", rangeArrow, timePart(range.copies_from, zone)] : [];
  }
}

export function progressParts(category: NormalizedMigrationCategory, zone: TimestampZone): TextPart[] | null {
  const range = category.copy_range;
  const copiedBackTo = range?.copied_back_to;
  if (!range) {
    return null;
  }

  if (category.operator_state === "notStarted") {
    return null;
  }

  if (category.operator_state === "copying" || category.operator_state === "waiting" || category.operator_state === "paused") {
    const walking = category.stored_state === "inProgress" || category.stored_state === "paused";
    if (!copiedBackTo) {
      return category.stored_state === "inProgress" ? ["Starting with the newest records."] : null;
    }
    if (walking && range.lower_bound === "date" && range.copies_from) {
      if (isOlder(copiedBackTo, range.copies_from)) {
        return ["Copied back to ", timePart(copiedBackTo, zone), category.stored_state === "paused" ? ". Done when it is resumed." : ". Done when the copy next runs."];
      }
      return ["Copied back to ", timePart(copiedBackTo, zone), ", stopping at ", timePart(range.copies_from, zone), "."];
    }
    if (walking && range.lower_bound === "none") {
      return ["Copied back to ", timePart(copiedBackTo, zone), ", continuing until RavenDB has nothing older."];
    }
    return ["Copied back to ", timePart(copiedBackTo, zone), "."];
  }

  if (!copiedBackTo) {
    return null;
  }
  return category.operator_state === "abandoned" ? ["Copied back to ", timePart(copiedBackTo, zone), " before it was abandoned."] : ["Copied back to ", timePart(copiedBackTo, zone), "."];
}

export function lockSentence(lockReason: string | null) {
  switch (lockReason) {
    case "copyFinished":
      return "The migration is finished, so this date can no longer change.";
    case "copyCancelling":
      return "The migration is being cancelled, so this date can no longer change.";
    case "categoryNotStarted":
      return "This category has not started. Its start sets the date.";
    case "categoryAbandoned":
      return "This category is abandoned, so its date can no longer change.";
    case "categoryFailed":
      return "This category is Failed and cannot be retried, so its date can no longer change.";
    default:
      return "This date cannot be changed now.";
  }
}

export function lockStatedElsewhere(lockReason: string | null) {
  return lockReason === "copyFinished" || lockReason === "copyCancelling" || lockReason === "categoryNotStarted";
}

export function evaluateCopiesFromDraft(input: CopiesFromDraftInput): CopiesFromDraft {
  const { category, choice, edited, zone } = input;
  const range = category.copy_range;
  const stored = storedDay(range, zone);
  const pickedNone = choice.mode === "none";
  const unchanged = !edited || (pickedNone ? range.lower_bound === "none" : range.lower_bound === "date" && choice.day === stored);
  if (unchanged) {
    return { unchanged: true, error: null, instant: null, clamped: false, finishesMigration: false };
  }
  if (pickedNone) {
    return { unchanged: false, error: null, instant: null, clamped: false, finishesMigration: false };
  }

  const error = validateDay(choice.day, range.earliest ? dayOf(range.earliest, zone) : null, range.latest ? dayOf(range.latest, zone) : null);
  if (error) {
    return { unchanged: false, error, instant: null, clamped: false, finishesMigration: false };
  }

  const { instant, clamped } = instantToSend(choice.day, zone, range.earliest);
  const copiedBackTo = range.copied_back_to;
  const copyAlreadyPassed = compareDays(choice.day, stored) === "later" && !!copiedBackTo && isOlder(copiedBackTo, instant);
  const finishesMigration = category.stored_state === "inProgress" && input.isLastOutstanding && copyAlreadyPassed;

  return { unchanged: false, error: null, instant, clamped, finishesMigration };
}

function timePart(iso: string, zone: TimestampZone) {
  return { iso, text: formatCopiesFrom(iso, zone) };
}

function isOlder(first: string, second: string) {
  return Date.parse(first) < Date.parse(second);
}

function toIsoSeconds(milliseconds: number) {
  return new Date(milliseconds).toISOString().replace(".000Z", "Z");
}
