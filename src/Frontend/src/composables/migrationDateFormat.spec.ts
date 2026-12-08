import { describe, expect, test } from "vitest";
import { formatCopiesFrom } from "@/composables/migrationDateFormat";

describe("formatCopiesFrom", () => {
  test("shows only the day for midnight in UTC", () => {
    expect(formatCopiesFrom("2026-10-01T00:00:00Z", "utc")).toBe(new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date("2026-10-01T00:00:00Z")));
  });

  test("adds the time when the instant is not midnight in UTC", () => {
    expect(formatCopiesFrom("2026-11-04T01:12:46Z", "utc")).toBe(new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" }).format(new Date("2026-11-04T01:12:46Z")));
  });

  test("judges midnight in the local zone for local time", () => {
    const localMidnight = new Date(2026, 9, 1);

    expect(formatCopiesFrom(localMidnight.toISOString(), "local")).toBe(new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(localMidnight));
  });

  test("adds the time when the instant is not midnight in the local zone", () => {
    const afterMidnight = new Date(2026, 9, 1, 1, 12, 46);

    expect(formatCopiesFrom(afterMidnight.toISOString(), "local")).toBe(new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(afterMidnight));
  });
});
