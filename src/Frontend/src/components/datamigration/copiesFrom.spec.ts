import { describe, expect, test } from "vitest";
import {
  compareDays,
  copiesFromChangedMessage,
  copiesFromParts,
  dayOf,
  evaluateCopiesFromDraft,
  instantToSend,
  lockSentence,
  lockStatedElsewhere,
  partsText,
  progressParts,
  startOfDay,
  unchangedDraftLine,
  validateDay,
  type CategoryWithCopyRange,
  type CopiesFromDraftInput,
} from "@/components/datamigration/copiesFrom";
import { formatCopiesFrom, formatDay } from "@/composables/migrationDateFormat";
import { normalizeMigrationStatus, type MigrationCategoryStatus, type MigrationCopyRange } from "@/resources/DataMigration";
import { createMigrationCategory } from "../../../test/preconditions";
import { migrationStatusTemplate } from "../../../test/mocks/data-migration-template";

const utcDay = (iso: string) => formatCopiesFrom(iso, "utc");

function category(overrides: Omit<Partial<MigrationCategoryStatus>, "copy_range"> & { copy_range?: Partial<MigrationCopyRange> } = {}): CategoryWithCopyRange {
  const { copy_range, ...rest } = overrides;
  const row = createMigrationCategory({ category_id: "ArchivedAndResolvedFailedMessages", stored_state: "inProgress", ...rest });
  row.copy_range = { ...row.copy_range!, ...copy_range };
  return normalizeMigrationStatus({ ...migrationStatusTemplate("copying"), categories: [row] }).categories[0] as CategoryWithCopyRange;
}

function draft(input: Partial<CopiesFromDraftInput> & { day?: string; mode?: "date" | "none" }) {
  const { day = "", mode = "date", ...rest } = input;
  return evaluateCopiesFromDraft({
    category: category(),
    choice: { mode, day },
    edited: true,
    zone: "utc",
    copierRunning: false,
    copierStopped: false,
    isLastOutstanding: false,
    ...rest,
  });
}

describe("days and instants", () => {
  test("the day of an instant depends on the zone", () => {
    expect(dayOf("2026-11-04T01:12:46Z", "utc")).toBe("2026-11-04");
    expect(dayOf(new Date(2026, 10, 3, 23, 30).toISOString(), "local")).toBe("2026-11-03");
  });

  test("the start of a UTC day is UTC midnight", () => {
    expect(startOfDay("2026-11-03", "utc")).toBe("2026-11-03T00:00:00Z");
  });

  test("the start of a local day is local midnight", () => {
    expect(startOfDay("2026-11-03", "local")).toBe(new Date(2026, 10, 3).toISOString().replace(".000Z", "Z"));
  });

  test("an instant before the earliest date is clamped to it", () => {
    expect(instantToSend("2026-11-03", "utc", "2026-11-04T00:00:00Z")).toEqual({ instant: "2026-11-04T00:00:00Z", clamped: true });
    expect(instantToSend("2026-11-05", "utc", "2026-11-04T00:00:00Z")).toEqual({ instant: "2026-11-05T00:00:00Z", clamped: false });
  });

  test("direction compares days with no date as the earliest", () => {
    expect(compareDays("2026-11-03", "2026-11-04")).toBe("earlier");
    expect(compareDays("2026-11-05", "2026-11-04")).toBe("later");
    expect(compareDays("2026-11-04", "2026-11-04")).toBe("same");
    expect(compareDays(null, "2026-11-04")).toBe("earlier");
    expect(compareDays("2026-11-04", null)).toBe("later");
    expect(compareDays(null, null)).toBe("same");
  });

  test("validation asks for a day inside the bounds", () => {
    expect(validateDay("", "2026-11-04", "2026-11-18")).toBe("Enter a date.");
    expect(validateDay("2026-11-03", "2026-11-04", "2026-11-18")).toBe(`Pick ${formatDay("2026-11-04")} or later.`);
    expect(validateDay("2026-11-19", "2026-11-04", "2026-11-18")).toBe(`Pick ${formatDay("2026-11-18")} or earlier.`);
    expect(validateDay("2026-11-10", "2026-11-04", "2026-11-18")).toBeNull();
    expect(validateDay("2020-01-01", null, null)).toBeNull();
  });
});

describe("card text", () => {
  test("the copies-from row follows the lower bound", () => {
    expect(partsText(copiesFromParts(category({ copy_range: { lower_bound: "date", copies_from: "2026-10-01T00:00:00Z" } }).copy_range, "utc"))).toBe(utcDay("2026-10-01T00:00:00Z"));
    expect(partsText(copiesFromParts(category({ stored_state: null, copy_range: { lower_bound: null, copies_from: null, earliest: "2026-11-04T00:00:00Z" } }).copy_range, "utc"))).toBe(
      `Chosen when it starts (default ${utcDay("2026-11-04T00:00:00Z")})`
    );
    expect(partsText(copiesFromParts(category({ stored_state: null, copy_range: { lower_bound: null, copies_from: null, earliest: null } }).copy_range, "utc"))).toBe("Chosen when it starts");
    expect(partsText(copiesFromParts(category({ copy_range: { lower_bound: "none", copies_from: null } }).copy_range, "utc"))).toBe("No limit: everything RavenDB holds");
  });

  test.each([
    ["not started", { stored_state: null }, null],
    ["copying, retried and not yet picked up", { stored_state: "notStarted" as const }, null],
    ["copying, inProgress without a cursor", { copy_range: { copied_back_to: null } }, "Starting with the newest records."],
    ["copying, inProgress past the date", { copy_range: { copies_from: "2026-11-10T00:00:00Z", copied_back_to: "2026-11-09T12:00:00Z" } }, `Copied back to ${utcDay("2026-11-09T12:00:00Z")}. Done when the copy next runs.`],
    ["copying, inProgress with a date", { copy_range: { copies_from: "2026-11-04T00:00:00Z", copied_back_to: "2026-11-09T12:00:00Z" } }, `Copied back to ${utcDay("2026-11-09T12:00:00Z")}, stopping at ${utcDay("2026-11-04T00:00:00Z")}.`],
    ["paused past the date", { stored_state: "paused" as const, copy_range: { copies_from: "2026-11-10T00:00:00Z", copied_back_to: "2026-11-09T12:00:00Z" } }, `Copied back to ${utcDay("2026-11-09T12:00:00Z")}. Done when it is resumed.`],
    [
      "paused with a date",
      { stored_state: "paused" as const, copy_range: { copies_from: "2026-11-04T00:00:00Z", copied_back_to: "2026-11-09T12:00:00Z" } },
      `Copied back to ${utcDay("2026-11-09T12:00:00Z")}, stopping at ${utcDay("2026-11-04T00:00:00Z")}.`,
    ],
    ["copying, inProgress without a lower bound", { copy_range: { lower_bound: "none", copies_from: null, copied_back_to: "2026-11-09T12:00:00Z" } }, `Copied back to ${utcDay("2026-11-09T12:00:00Z")}, continuing until RavenDB has nothing older.`],
    ["done with a cursor", { stored_state: "complete" as const, copy_range: { copied_back_to: "2026-11-04T01:13:20Z" } }, `Copied back to ${utcDay("2026-11-04T01:13:20Z")}.`],
    ["failed with a cursor", { stored_state: "halted" as const, copy_range: { copied_back_to: "2026-11-04T01:13:20Z" } }, `Copied back to ${utcDay("2026-11-04T01:13:20Z")}.`],
    ["abandoned with a cursor", { stored_state: "abandoned" as const, copy_range: { copied_back_to: "2026-11-04T01:13:20Z" } }, `Copied back to ${utcDay("2026-11-04T01:13:20Z")} before it was abandoned.`],
    ["done without a cursor", { stored_state: "complete" as const, copy_range: { copied_back_to: null } }, null],
  ])("the progress row for %s", (_name, overrides, expected) => {
    const parts = progressParts(category(overrides), "utc");

    expect(parts === null ? null : partsText(parts)).toBe(expected);
  });

  test("each lock has its own sentence", () => {
    expect(lockSentence("copyFinished")).toBe("The migration is finished, so this date can no longer change.");
    expect(lockSentence("copyCancelling")).toBe("The migration is being cancelled, so this date can no longer change.");
    expect(lockSentence("categoryNotStarted")).toBe("This category has not started. Its start sets the date.");
    expect(lockSentence("categoryAbandoned")).toBe("This category is abandoned, so its date can no longer change.");
    expect(lockSentence("categoryFailed")).toBe("This category is Failed and cannot be retried, so its date can no longer change.");
    expect(lockSentence("somethingNew")).toBe("This date cannot be changed now.");
  });

  test.each([
    ["copyFinished", true],
    ["copyCancelling", true],
    ["categoryNotStarted", true],
    ["categoryAbandoned", false],
    ["categoryFailed", false],
    ["somethingNew", false],
    [null, false],
  ])("the card leaves the %s lock to the rest of the page: %s", (lock, expected) => {
    expect(lockStatedElsewhere(lock)).toBe(expected);
  });
});

describe("what happens", () => {
  const archived = { copies_from: "2026-11-08T01:40:03Z", copied_back_to: "2026-11-15T09:27:51Z", earliest: "2026-11-08T00:00:00Z", latest: "2026-11-18T01:12:40Z" };

  test("an untouched draft is unchanged", () => {
    const result = draft({ edited: false, day: "2026-11-08" });

    expect(result).toMatchObject({ unchanged: true, error: null, instant: null, lines: [unchangedDraftLine] });
  });

  test("an untouched draft shows no error even when the stored day is before the earliest day", () => {
    const result = draft({ edited: false, day: "2026-11-04", category: category({ copy_range: { copies_from: "2026-11-04T01:12:46Z", earliest: "2026-11-05T00:00:00Z" } }) });

    expect(result.unchanged).toBe(true);
    expect(result.error).toBeNull();
  });

  test("picking the stored day again is unchanged", () => {
    const result = draft({ day: "2026-11-08", category: category({ copy_range: archived }) });

    expect(result.unchanged).toBe(true);
  });

  test("an invalid day reports the error and no lines", () => {
    const result = draft({ day: "2026-11-01", category: category({ copy_range: archived }) });

    expect(result.error).toBe(`Pick ${formatDay("2026-11-08")} or later.`);
    expect(result.lines).toEqual([]);
  });

  test("a later date on a started category keeps copied rows and stops sooner", () => {
    const result = draft({ day: "2026-11-12", category: category({ copy_range: archived }) });
    const date = utcDay("2026-11-12T00:00:00Z");

    expect(result.instant).toBe("2026-11-12T00:00:00Z");
    expect(result.lines).toEqual([`Records from before ${date} are not copied. Records already copied stay in the SQL database, including any from before ${date}.`, `The copy stops at ${date} instead of ${utcDay(archived.copies_from)}.`]);
  });

  test("a later date the copy already passed makes the category Done", () => {
    const result = draft({ day: "2026-11-16", category: category({ copy_range: archived }) });

    expect(result.lines).toContain(`The copy has already reached ${utcDay(archived.copied_back_to)}, so this category is Done as soon as the copy runs again.`);
    expect(result.finishesMigration).toBe(false);
  });

  test("a later date the paused copy already passed makes the category Done when it is resumed", () => {
    const result = draft({ day: "2026-11-16", category: category({ stored_state: "paused", copy_range: archived }), isLastOutstanding: true });

    expect(result.lines).toContain(`The copy has already reached ${utcDay(archived.copied_back_to)}, so this category is Done as soon as it is resumed.`);
    expect(result.finishesMigration).toBe(false);
  });

  test("a later date on a paused category stops the copy sooner", () => {
    const result = draft({ day: "2026-11-12", category: category({ stored_state: "paused", copy_range: archived }) });

    expect(result.lines).toContain(`The copy stops at ${utcDay("2026-11-12T00:00:00Z")} instead of ${utcDay(archived.copies_from)}.`);
  });

  test("a later date the copy already passed finishes the migration on the last category", () => {
    const result = draft({ day: "2026-11-16", category: category({ copy_range: archived }), isLastOutstanding: true });

    expect(result.finishesMigration).toBe(true);
    expect(result.lines).toContain("This is the last category still to finish. When it is Done the migration finishes, and no date can change after that.");
  });

  test("a later date on a retried category that has not copied yet only limits the copy", () => {
    const result = draft({ day: "2026-11-12", category: category({ stored_state: "notStarted", copy_range: { ...archived, lower_bound: "date", copied_back_to: null } }) });

    expect(result.lines[0]).toBe(`Records from before ${utcDay("2026-11-12T00:00:00Z")} are not copied.`);
  });

  test("a later date on a Done category removes nothing", () => {
    const result = draft({ day: "2026-11-12", category: category({ stored_state: "complete", copy_range: { ...archived, copied_back_to: "2026-11-08T01:40:10Z" } }) });

    expect(result.lines).toContain("This category is Done, so nothing more is copied and nothing is removed.");
  });

  test("an earlier date continues the copy and warns about retention", () => {
    const result = draft({ day: "2026-11-05", category: category({ copy_range: { ...archived, earliest: "2026-11-04T00:00:00Z" } }) });

    expect(result.lines).toEqual([
      `The copy continues past ${utcDay(archived.copies_from)} back to ${utcDay("2026-11-05T00:00:00Z")}. Records already copied are not read again.`,
      "RavenDB keeps deleting records older than its retention period while the copy runs, so the oldest records can be gone before the copy reaches them.",
    ]);
  });

  test("an earlier date reopens a Done category", () => {
    const result = draft({ day: "2026-11-05", category: category({ stored_state: "complete", copy_range: { ...archived, earliest: "2026-11-04T00:00:00Z", copied_back_to: "2026-11-08T01:40:10Z" } }) });

    expect(result.lines).toContain(`This category is Done. It goes back to Copying and continues from ${utcDay("2026-11-08T01:40:10Z")}.`);
  });

  test("an earlier date on a Done category already copied past it keeps it Done", () => {
    const result = draft({ day: "2026-11-06", category: category({ stored_state: "complete", copy_range: { ...archived, earliest: "2026-11-04T00:00:00Z", copied_back_to: "2026-11-05T12:00:00Z" } }) });

    expect(result.lines).toContain(`This category is Done and already copied back to ${utcDay("2026-11-05T12:00:00Z")}, past ${utcDay("2026-11-06T00:00:00Z")}, so it stays Done.`);
    expect(result.lines.some((line) => line.includes("goes back to Copying"))).toBe(false);
  });

  test("no start date continues until RavenDB has nothing older", () => {
    const result = draft({ mode: "none", category: category({ copy_range: { ...archived, earliest: null, accepts_no_lower_bound: true } }) });

    expect(result.instant).toBeNull();
    expect(result.lines[0]).toBe(`The copy continues past ${utcDay(archived.copies_from)} until RavenDB has nothing older. Records already copied are not read again.`);
  });

  test("an earlier date on a retried category that has not copied yet applies when it copies again", () => {
    const result = draft({ day: "2026-11-05", category: category({ stored_state: "notStarted", copy_range: { ...archived, earliest: "2026-11-04T00:00:00Z", copied_back_to: null } }) });

    expect(result.lines[0]).toBe(`When this category starts, it copies back to ${utcDay("2026-11-05T00:00:00Z")}.`);
  });

  test("a Failed category stays Failed", () => {
    const result = draft({ day: "2026-11-12", category: category({ stored_state: "completeWithErrors", copy_range: archived }) });

    expect(result.lines).toContain("This category stays Failed until it is retried or abandoned. The new date applies after a retry.");
  });

  test("the copier state adds its own line", () => {
    const running = category({ copy_range: archived });

    expect(draft({ day: "2026-11-12", category: running, copierRunning: true }).lines).toContain("The running copy stops and starts again to apply the new date.");
    expect(draft({ day: "2026-11-12", category: category({ stored_state: "paused", copy_range: archived }) }).lines).toContain("This category is paused. The new date applies when you resume it.");
    expect(draft({ day: "2026-11-12", category: running, copierStopped: true }).lines).toContain("The copy stopped on an error. Changing the date starts it again.");
  });

  test("a category this build does not copy says the date waits", () => {
    const result = draft({ day: "2026-11-12", category: category({ copyable: false, copy_range: archived }) });

    expect(result.lines).toContain("This version of ServiceControl cannot copy this category. The new date applies once it can.");
  });

  test("an earliest date equal to the latest says only one date is left", () => {
    const result = draft({ day: "2026-11-18", category: category({ copy_range: { ...archived, earliest: "2026-11-18T01:12:40Z", latest: "2026-11-18T01:12:40Z" } }) });

    expect(result.instant).toBe("2026-11-18T01:12:40Z");
    expect(result.clamped).toBe(true);
    expect(result.lines).toContain(`Every record RavenDB holds is older than this category's retention period, so the only date left stops the copy at ${utcDay("2026-11-18T01:12:40Z")}.`);
  });

  test("the start of a local day before the earliest instant is clamped to it", () => {
    const earliest = new Date(2026, 10, 4, 6).toISOString().replace(".000Z", "Z");
    const result = draft({ zone: "local", day: "2026-11-04", category: category({ copy_range: { ...archived, copies_from: new Date(2026, 10, 8, 1).toISOString(), earliest } }) });

    expect(result.instant).toBe(earliest);
    expect(result.clamped).toBe(true);
  });
});

describe("changed message", () => {
  const label = "Archived and resolved failed messages";
  const running = () => category({ operator_state: "copying", copy_range: { lower_bound: "date", copies_from: "2026-11-08T00:00:00Z" } });
  const done = () => category({ operator_state: "done", copy_range: { lower_bound: "date", copies_from: "2026-11-08T00:00:00Z" } });

  test("no start date copies everything", () => {
    expect(copiesFromChangedMessage(label, null, running(), running(), "utc")).toBe(`${label} copies everything RavenDB holds.`);
  });

  test("an unknown category states only the date", () => {
    expect(copiesFromChangedMessage(label, "2026-11-10T00:00:00Z", undefined, undefined, "utc")).toBe(`${label} copies from ${utcDay("2026-11-10T00:00:00Z")}.`);
  });

  test("a category that has not started applies the date when it starts", () => {
    const before = category({ stored_state: "notStarted", operator_state: "notStarted" });

    expect(copiesFromChangedMessage(label, "2026-11-10T00:00:00Z", before, before, "utc")).toBe(`${label} copies from ${utcDay("2026-11-10T00:00:00Z")} when it starts.`);
  });

  test("a Failed category applies the date after a retry", () => {
    const before = category({ stored_state: "halted", operator_state: "failed" });

    expect(copiesFromChangedMessage(label, "2026-11-10T00:00:00Z", before, before, "utc")).toBe(`${label} copies from ${utcDay("2026-11-10T00:00:00Z")} after it is retried.`);
  });

  test("a later date keeps the rows already copied", () => {
    expect(copiesFromChangedMessage(label, "2026-11-10T00:00:00Z", running(), running(), "utc")).toBe(`${label} copies from ${utcDay("2026-11-10T00:00:00Z")}. Records already copied stay in the SQL database.`);
  });

  test("a date after no start date keeps the rows already copied", () => {
    const before = category({ operator_state: "copying", copy_range: { lower_bound: "none", copies_from: null } });

    expect(copiesFromChangedMessage(label, "2026-11-10T00:00:00Z", before, before, "utc")).toBe(`${label} copies from ${utcDay("2026-11-10T00:00:00Z")}. Records already copied stay in the SQL database.`);
  });

  test("an earlier date on a running category says how far back it copies", () => {
    expect(copiesFromChangedMessage(label, "2026-11-05T00:00:00Z", running(), running(), "utc")).toBe(`${label} copies back to ${utcDay("2026-11-05T00:00:00Z")}.`);
  });

  test("an earlier date that reopens a Done category the copier is on says it is copying again", () => {
    expect(copiesFromChangedMessage(label, "2026-11-05T00:00:00Z", done(), running(), "utc")).toBe(`${label} copies back to ${utcDay("2026-11-05T00:00:00Z")} and is copying again.`);
  });

  test("an earlier date that reopens a Done category while another copies says it is waiting to copy again", () => {
    const after = category({ operator_state: "waiting", copy_range: { lower_bound: "date", copies_from: "2026-11-05T00:00:00Z" } });

    expect(copiesFromChangedMessage(label, "2026-11-05T00:00:00Z", done(), after, "utc")).toBe(`${label} copies back to ${utcDay("2026-11-05T00:00:00Z")} and is waiting to copy again.`);
  });
});
