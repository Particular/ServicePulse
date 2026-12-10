import { describe, expect, test } from "vitest";
import { categoryLabel, categoryPercent, normalizeMigrationStatus, type MigrationStatusResponse, type NormalizedMigrationCategory } from "@/resources/DataMigration";
import { createMigrationStatusFor, type DataMigrationStatusScenario } from "../../test/preconditions";

const archived = "ArchivedAndResolvedFailedMessages";

function category(scenario: DataMigrationStatusScenario, categoryId: string): NormalizedMigrationCategory {
  const found = normalizeMigrationStatus(createMigrationStatusFor(scenario)).categories.find((row) => row.category_id === categoryId);
  if (!found) {
    throw new Error(`No category ${categoryId}`);
  }
  return found;
}

describe("categoryLabel", () => {
  test("labels known categories and falls back to the id", () => {
    expect(categoryLabel(archived)).toBe("Archived and resolved failed messages");
    expect(categoryLabel("PendingIntegrationEvents")).toBe("Integration events not yet sent");
    expect(categoryLabel("RetryBatchHistory")).toBe("RetryBatchHistory");
  });
});

describe("categoryPercent", () => {
  test("is the processed share of the total, rounded down", () => {
    expect(categoryPercent(category("copying", archived))).toBe(3);
  });

  test("is 100 for a Done category", () => {
    expect(categoryPercent({ ...category("copying", "EventLog"), copied_count: 1 })).toBe(100);
  });

  test("never exceeds 100", () => {
    expect(categoryPercent({ ...category("copying", archived), copied_count: 5_000_000 })).toBe(100);
  });

  test("is omitted without a total", () => {
    expect(categoryPercent(category("copying-without-totals", archived))).toBeUndefined();
    expect(categoryPercent(category("copying-without-totals", "EventLog"))).toBeUndefined();
  });

  test("is omitted for a total of zero", () => {
    expect(categoryPercent({ ...category("copying", archived), source_total: 0 })).toBeUndefined();
  });
});

describe("normalizeMigrationStatus", () => {
  test.each([
    ["false", false],
    ["null", null],
    ["a string", "migration"],
    ["an object without a phase", {}],
  ])("rejects %s with a clear error", (_name, body) => {
    expect(() => normalizeMigrationStatus(body as unknown as MigrationStatusResponse)).toThrow("ServiceControl returned a migration status that this version of ServicePulse cannot read.");
  });

  test.each(["copier", "optional"] as const)("rejects a response without %s with a clear error", (key) => {
    const status: Partial<MigrationStatusResponse> = createMigrationStatusFor("copying");
    delete status[key];

    expect(() => normalizeMigrationStatus(status as MigrationStatusResponse)).toThrow("ServiceControl returned a migration status that this version of ServicePulse cannot read.");
  });

  test("defaults the optional lists a response leaves out", () => {
    const status: Partial<MigrationStatusResponse> = createMigrationStatusFor("copying");
    delete status.available_actions;
    delete status.categories;

    const normalized = normalizeMigrationStatus(status as MigrationStatusResponse);

    expect(normalized.available_actions).toEqual([]);
    expect(normalized.categories).toEqual([]);
  });
});
