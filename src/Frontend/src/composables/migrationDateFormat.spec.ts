import { describe, expect, test } from "vitest";
import { formatCopiesFrom, formatDay } from "@/composables/migrationDateFormat";

describe("formatCopiesFrom", () => {
  test("shows only the day for midnight in UTC", () => {
    expect(formatCopiesFrom("2026-10-01T00:00:00Z", "utc")).toBe("Thursday, October 1, 2026");
  });

  test("adds the time when the instant is not midnight in UTC", () => {
    expect(formatCopiesFrom("2026-11-04T01:12:46Z", "utc")).toBe("Wednesday, November 4, 2026 1:12 AM");
  });

  test("judges midnight in the local zone for local time", () => {
    expect(formatCopiesFrom(new Date(2026, 9, 1).toISOString(), "local")).toBe("Thursday, October 1, 2026");
  });

  test("adds the time when the instant is not midnight in the local zone", () => {
    expect(formatCopiesFrom(new Date(2026, 9, 1, 1, 12, 46).toISOString(), "local")).toBe("Thursday, October 1, 2026 1:12 AM");
  });
});

describe("formatDay", () => {
  test("shows the calendar day whatever the local zone", () => {
    expect(formatDay("2026-10-01")).toBe("Thursday, October 1, 2026");
  });
});
