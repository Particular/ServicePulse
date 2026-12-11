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
  copierRunning: boolean;
  copierStopped: boolean;
  isLastOutstanding: boolean;
}

export interface CopiesFromDraft {
  unchanged: boolean;
  error: string | null;
  instant: string | null;
  clamped: boolean;
  lines: string[];
  finishesMigration: boolean;
}

export const unchangedDraftLine = "This is the date it copies from. Pick another day to change it.";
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

export function currentStateParts(category: CategoryWithCopyRange, zone: TimestampZone): TextPart[] {
  const range = category.copy_range;
  if (range.lower_bound === "none" || !range.copies_from) {
    return ["It copies everything RavenDB holds."];
  }

  const progress = progressParts(category, zone);
  return ["It copies from ", timePart(range.copies_from, zone), ` (${zoneLabel(zone)}).`, ...(progress ? [" ", ...progress] : [])];
}

export function changedUnderneathText(range: NormalizedMigrationCopyRange, zone: TimestampZone) {
  const now = range.lower_bound === "date" && range.copies_from ? `It now copies from ${formatCopiesFrom(range.copies_from, zone)}.` : "It now copies everything RavenDB holds.";
  return `The date changed while this dialog was open. ${now}`;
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

export function copiesFromChangedMessage(label: string, copiesFrom: string | null, before: NormalizedMigrationCategory | undefined, after: NormalizedMigrationCategory | undefined, zone: TimestampZone) {
  if (copiesFrom === null) {
    return `${label} copies everything RavenDB holds.`;
  }

  const date = formatCopiesFrom(copiesFrom, zone);
  if (!before) {
    return `${label} copies from ${date}.`;
  }
  if (before.stored_state === "notStarted") {
    return `${label} copies from ${date} when it starts.`;
  }
  if (before.stored_state === "halted" || before.stored_state === "completeWithErrors") {
    return `${label} copies from ${date} after it is retried.`;
  }

  const previous = before.copy_range?.lower_bound === "date" ? before.copy_range.copies_from : null;
  if (previous === null || Date.parse(copiesFrom) > Date.parse(previous)) {
    return `${label} copies from ${date}. Records already copied stay in the SQL database.`;
  }
  if (before.operator_state === "done" && after?.operator_state === "copying") {
    return `${label} copies back to ${date} and is copying again.`;
  }
  if (before.operator_state === "done" && after?.operator_state === "waiting") {
    return `${label} copies back to ${date} and is waiting to copy again.`;
  }
  return `${label} copies back to ${date}.`;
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
    return { unchanged: true, error: null, instant: null, clamped: false, lines: [unchangedDraftLine], finishesMigration: false };
  }

  let instant: string | null = null;
  let clamped = false;
  if (!pickedNone) {
    const error = validateDay(choice.day, range.earliest ? dayOf(range.earliest, zone) : null, range.latest ? dayOf(range.latest, zone) : null);
    if (error) {
      return { unchanged: false, error, instant: null, clamped: false, lines: [], finishesMigration: false };
    }
    ({ instant, clamped } = instantToSend(choice.day, zone, range.earliest));
  }

  const format = (iso: string) => formatCopiesFrom(iso, zone);
  const newText = instant ? format(instant) : null;
  const old = range.lower_bound === "date" ? range.copies_from : null;
  const copiedBackTo = range.copied_back_to;
  const storedState = category.stored_state;
  const walking = storedState === "inProgress" || storedState === "paused";
  const lines: string[] = [];
  let finishesMigration = false;

  const direction = compareDays(pickedNone ? null : choice.day, stored);
  if (direction === "later" && newText && instant) {
    lines.push(storedState === "notStarted" ? `Records from before ${newText} are not copied.` : `Records from before ${newText} are not copied. Records already copied stay in the SQL database, including any from before ${newText}.`);
    if (walking && copiedBackTo && isOlder(copiedBackTo, instant)) {
      lines.push(
        storedState === "paused"
          ? `The copy has already reached ${format(copiedBackTo)}, so this category is Done as soon as it is resumed.`
          : `The copy has already reached ${format(copiedBackTo)}, so this category is Done as soon as the copy runs again.`
      );
      finishesMigration = storedState === "inProgress" && input.isLastOutstanding;
    } else if (walking) {
      lines.push(old ? `The copy stops at ${newText} instead of ${format(old)}.` : `The copy stops at ${newText} instead of continuing until RavenDB has nothing older.`);
    }
    if (storedState === "complete") {
      lines.push("This category is Done, so nothing more is copied and nothing is removed.");
    }
  } else if (direction === "earlier") {
    if (storedState === "notStarted") {
      lines.push(newText ? `When this category starts, it copies back to ${newText}.` : "When this category starts, it copies everything RavenDB holds.");
    } else {
      const continues = old ? `The copy continues past ${format(old)}` : "The copy continues";
      lines.push(`${continues} ${newText ? `back to ${newText}` : "until RavenDB has nothing older"}. Records already copied are not read again.`);
    }
    if (storedState === "complete") {
      lines.push(
        copiedBackTo && instant && isOlder(copiedBackTo, instant)
          ? `This category is Done and already copied back to ${format(copiedBackTo)}, past ${newText}, so it stays Done.`
          : `This category is Done. It goes back to Copying and continues from ${copiedBackTo ? format(copiedBackTo) : "where it stopped"}.`
      );
    }
  }
  if (storedState === "halted" || storedState === "completeWithErrors") {
    lines.push("This category stays Failed until it is retried or abandoned. The new date applies after a retry.");
  }
  if (direction === "earlier" && range.earliest) {
    lines.push("RavenDB keeps deleting records older than its retention period while the copy runs, so the oldest records can be gone before the copy reaches them.");
  }

  if (range.earliest && range.latest && Date.parse(range.earliest) === Date.parse(range.latest)) {
    lines.push(`Every record RavenDB holds is older than this category's retention period, so the only date left stops the copy at ${format(range.latest)}.`);
  }
  if (!category.copyable) {
    lines.push("This version of ServiceControl cannot copy this category. The new date applies once it can.");
  }
  if (input.copierRunning) {
    lines.push("The running copy stops and starts again to apply the new date.");
  }
  if (category.operator_state === "paused") {
    lines.push("This category is paused. The new date applies when you resume it.");
  }
  if (input.copierStopped) {
    lines.push("The copy stopped on an error. Changing the date starts it again.");
  }
  if (input.isLastOutstanding) {
    lines.push("This is the last category still to finish. When it is Done the migration finishes, and no date can change after that.");
  }

  return { unchanged: false, error: null, instant, clamped, lines, finishesMigration };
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
