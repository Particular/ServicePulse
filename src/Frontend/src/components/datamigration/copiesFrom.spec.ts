import { describe, expect, test } from "vitest";
import {
  compareDays,
  copiesFromParts,
  dayOf,
  evaluateCopiesFromDraft,
  instantToSend,
  lockSentence,
  lockStatedElsewhere,
  partsText,
  progressParts,
  startOfDay,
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
    expect(partsText(copiesFromParts(category({ copy_range: { lower_bound: "date", copies_from: "2026-10-01T00:00:00Z" } }).copy_range, "utc"))).toBe(`Today → ${utcDay("2026-10-01T00:00:00Z")}`);
    expect(partsText(copiesFromParts(category({ stored_state: null, copy_range: { lower_bound: null, copies_from: null, earliest: "2026-11-04T00:00:00Z" } }).copy_range, "utc"))).toBe(
      `Chosen when it starts (default ${utcDay("2026-11-04T00:00:00Z")})`
    );
    expect(partsText(copiesFromParts(category({ stored_state: null, copy_range: { lower_bound: null, copies_from: null, earliest: null } }).copy_range, "utc"))).toBe("Chosen when it starts");
    expect(partsText(copiesFromParts(category({ copy_range: { lower_bound: "none", copies_from: null } }).copy_range, "utc"))).toBe("All data");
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

describe("draft", () => {
  const archived = { copies_from: "2026-11-08T01:40:03Z", copied_back_to: "2026-11-15T09:27:51Z", earliest: "2026-11-08T00:00:00Z", latest: "2026-11-18T01:12:40Z" };

  test("an untouched draft is unchanged", () => {
    const result = draft({ edited: false, day: "2026-11-08" });

    expect(result).toMatchObject({ unchanged: true, error: null, instant: null });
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

  test("an invalid day reports the error and sends nothing", () => {
    const result = draft({ day: "2026-11-01", category: category({ copy_range: archived }) });

    expect(result.error).toBe(`Pick ${formatDay("2026-11-08")} or later.`);
    expect(result.instant).toBeNull();
  });

  test("a picked day is sent as the start of that day", () => {
    const result = draft({ day: "2026-11-12", category: category({ copy_range: archived }) });

    expect(result).toMatchObject({ unchanged: false, error: null, instant: "2026-11-12T00:00:00Z", clamped: false });
  });

  test("All data sends no instant", () => {
    const result = draft({ mode: "none", category: category({ copy_range: { ...archived, earliest: null, accepts_no_lower_bound: true } }) });

    expect(result).toMatchObject({ unchanged: false, error: null, instant: null });
  });

  test("a later date the copy already passed finishes the migration on the last category", () => {
    const result = draft({ day: "2026-11-16", category: category({ copy_range: archived }), isLastOutstanding: true });

    expect(result.finishesMigration).toBe(true);
  });

  test.each([
    ["the category is not the last one", { day: "2026-11-16", category: category({ copy_range: archived }), isLastOutstanding: false }],
    ["the copy has not passed the date", { day: "2026-11-12", category: category({ copy_range: archived }), isLastOutstanding: true }],
    ["the category is paused", { day: "2026-11-16", category: category({ stored_state: "paused", copy_range: archived }), isLastOutstanding: true }],
    ["the date is earlier", { day: "2026-11-08", category: category({ copy_range: { ...archived, copies_from: "2026-11-10T00:00:00Z", copied_back_to: "2026-11-09T00:00:00Z" } }), isLastOutstanding: true }],
  ])("a later date does not finish the migration when %s", (_name, input) => {
    expect(draft(input).finishesMigration).toBe(false);
  });

  test("an earliest date equal to the latest clamps to it", () => {
    const result = draft({ day: "2026-11-18", category: category({ copy_range: { ...archived, earliest: "2026-11-18T01:12:40Z", latest: "2026-11-18T01:12:40Z" } }) });

    expect(result.instant).toBe("2026-11-18T01:12:40Z");
    expect(result.clamped).toBe(true);
  });

  test("the start of a local day before the earliest instant is clamped to it", () => {
    const earliest = new Date(2026, 10, 4, 6).toISOString().replace(".000Z", "Z");
    const result = draft({ zone: "local", day: "2026-11-04", category: category({ copy_range: { ...archived, copies_from: new Date(2026, 10, 8, 1).toISOString(), earliest } }) });

    expect(result.instant).toBe(earliest);
    expect(result.clamped).toBe(true);
  });
});
