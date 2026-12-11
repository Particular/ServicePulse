import { describe, expect, test } from "vitest";
import { formatCopiesFrom, formatDay } from "@/composables/migrationDateFormat";

describe("formatCopiesFrom", () => {
  test("shows only the day for midnight in UTC", () => {
    expect(formatCopiesFrom("2026-10-01T00:00:00Z", "utc", "en-US")).toBe("Oct 1, 2026");
  });

  test("adds the time when the instant is not midnight in UTC", () => {
    expect(formatCopiesFrom("2026-11-04T01:12:46Z", "utc", "en-US")).toBe("Nov 4, 2026, 1:12 AM");
  });

  test("judges midnight in the local zone for local time", () => {
    expect(formatCopiesFrom(new Date(2026, 9, 1).toISOString(), "local", "en-US")).toBe("Oct 1, 2026");
  });

  test("adds the time when the instant is not midnight in the local zone", () => {
    expect(formatCopiesFrom(new Date(2026, 9, 1, 1, 12, 46).toISOString(), "local", "en-US")).toBe("Oct 1, 2026, 1:12 AM");
  });

  test("follows the conventions of the given locale", () => {
    expect(formatCopiesFrom("2026-11-04T01:12:46Z", "utc", "de-DE")).toBe("04.11.2026, 01:12");
  });

  test("uses the runtime locale when none is given", () => {
    expect(formatCopiesFrom("2026-11-04T01:12:46Z", "utc")).toBe(formatCopiesFrom("2026-11-04T01:12:46Z", "utc", Intl.DateTimeFormat().resolvedOptions().locale));
  });
});

describe("formatDay", () => {
  test("shows the calendar day whatever the local zone", () => {
    expect(formatDay("2026-10-01", "en-US")).toBe("Oct 1, 2026");
  });

  test("follows the conventions of the given locale", () => {
    expect(formatDay("2026-10-01", "de-DE")).toBe("01.10.2026");
  });
});
