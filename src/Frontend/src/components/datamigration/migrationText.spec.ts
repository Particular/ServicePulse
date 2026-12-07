import { describe, expect, test } from "vitest";
import { failedSentence, failedWhileCopyingSentence, notCopyableText, notStartedSentence, pausedSentence, pausedRetentionWarning } from "@/components/datamigration/migrationText";
import type { MigrationOperatorState } from "@/resources/DataMigration";

describe("notCopyableText", () => {
  test.each<[MigrationOperatorState, string | null]>([
    ["notStarted", "This version of ServiceControl cannot copy this category, so it cannot be started."],
    ["copying", "This version of ServiceControl cannot copy this category, so it waits for a version that can."],
    ["paused", "This version of ServiceControl cannot copy this category, so it waits for a version that can."],
    ["done", null],
    ["failed", null],
    ["abandoned", null],
  ])("a category this version cannot copy while %s", (operatorState, expected) => {
    expect(notCopyableText({ copyable: false, operator_state: operatorState })).toBe(expected);
  });

  test("a copyable category has no note", () => {
    expect(notCopyableText({ copyable: true, operator_state: "notStarted" })).toBeNull();
  });
});

describe("phase sentences", () => {
  test("agree in number with the categories they name", () => {
    expect(failedSentence(["Archived and resolved failed messages"], true)).toBe("Archived and resolved failed messages is Failed. Retry or abandon it, or cancel the remaining migration.");
    expect(failedSentence(["Event log", "Group comments", "Message bodies"], true)).toBe("Event log, Group comments and Message bodies are Failed. Retry or abandon them, or cancel the remaining migration.");
    expect(pausedSentence(["Event log", "Group comments"])).toBe(`Event log and Group comments are paused. ${pausedRetentionWarning}`);
    expect(notStartedSentence(1, 4)).toBe("1 of 4 background categories is not started. Start or abandon it on the Data migration page.");
    expect(notStartedSentence(3, 4)).toBe("3 of 4 background categories are not started. Start or abandon them on the Data migration page.");
  });

  test.each([
    ["one category", ["Event log"], "Event log is Failed. Abandon it, or cancel the remaining migration."],
    ["several categories", ["Event log", "Message bodies"], "Event log and Message bodies are Failed. Abandon them, or cancel the remaining migration."],
  ])("offer only Abandon when no Failed category can be retried, for %s", (_name, names, expected) => {
    expect(failedSentence(names, false)).toBe(expected);
  });

  test("say the copy goes on when a category is Failed while another copies", () => {
    expect(failedWhileCopyingSentence(["Event log"], false)).toBe("Event log is Failed. Abandon it, or cancel the remaining migration. ServiceControl keeps copying the other categories in the background.");
  });
});
