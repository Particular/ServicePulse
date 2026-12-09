import { afterEach, beforeEach, describe, expect, test } from "vitest";
import { defineComponent, h } from "vue";
import { makeDriverForTests, render, screen, userEvent } from "@component-test-utils";
import { fireEvent, waitFor } from "@testing-library/vue";
import { createPinia, setActivePinia } from "pinia";
import CategoryCopiesFrom from "@/components/datamigration/CategoryCopiesFrom.vue";
import CategoryRow from "@/components/datamigration/CategoryRow.vue";
import { formatCopiesFrom } from "@/composables/migrationDateFormat";
import { useDataMigrationStore } from "@/stores/DataMigrationStore";
import { useTimestampZone } from "@/composables/timestampZone";
import { categoryLabel, normalizeMigrationStatus, type MigrationCategoryStatus, type MigrationCopyRange, type MigrationStatusResponse, type NormalizedMigrationCategory, type NormalizedMigrationCopyRange } from "@/resources/DataMigration";
import * as precondition from "../../../test/preconditions";
import { mockServer } from "../../../test/mock-server";
import { migrationStatusTemplate } from "../../../test/mocks/data-migration-template";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";
import { minimumSCVersionForDataMigration } from "@/components/datamigration/isDataMigrationSupported";

const headingId = "category-heading";
const utc = (iso: string) => formatCopiesFrom(iso, "utc");

function loadStatus(status: MigrationStatusResponse) {
  const store = useDataMigrationStore();
  store.response = normalizeMigrationStatus(status);
  store.availability = "available";
  return store;
}

function withCategory(categoryId: string, patch: Omit<Partial<MigrationCategoryStatus>, "copy_range"> & { copy_range?: Partial<MigrationCopyRange> } = {}, template: Parameters<typeof migrationStatusTemplate>[0] = "copying") {
  const status = migrationStatusTemplate(template);
  const row = status.categories.find((category) => category.category_id === categoryId)!;
  const { copy_range, ...rest } = patch;
  Object.assign(row, rest);
  row.copy_range = { ...row.copy_range!, ...copy_range };
  return status;
}

const Host = defineComponent({
  props: { categoryId: { type: String, required: true }, changeAllowed: { type: Boolean, default: true } },
  setup(props) {
    const store = useDataMigrationStore();
    return () => {
      const category = store.response?.categories.find((row) => row.category_id === props.categoryId);
      const label = categoryLabel(props.categoryId);
      return h("div", [
        h("h3", { id: headingId, tabindex: -1 }, label),
        category?.copy_range
          ? h(CategoryCopiesFrom, {
              category: category as NormalizedMigrationCategory & { copy_range: NormalizedMigrationCopyRange },
              label,
              changeAllowed: props.changeAllowed,
              headingId,
              onFocusHeading: () => document.getElementById(headingId)?.focus(),
            })
          : null,
      ]);
    };
  },
});

function renderSection(status: MigrationStatusResponse, categoryId: string, { changeAllowed = true } = {}) {
  loadStatus(status);
  return render(Host, { props: { categoryId, changeAllowed } });
}

function rowText(label: string) {
  const term = screen.queryByText(label, { selector: "dt" });
  return term?.nextElementSibling?.querySelector("span")?.textContent?.replace(/\s+/g, " ").trim() ?? null;
}

describe("CategoryCopiesFrom", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    useEnvironmentAndVersionsStore().environment.sc_version = minimumSCVersionForDataMigration;
    useTimestampZone().zone.value = "utc";
    const modalDisplay = document.createElement("div");
    modalDisplay.id = "modalDisplay";
    document.body.appendChild(modalDisplay);
  });

  afterEach(() => {
    mockServer.resetHandlers();
    useTimestampZone().zone.value = "local";
    document.getElementById("modalDisplay")?.remove();
  });

  describe("copies from", () => {
    test("shows the stored date", () => {
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Copies from")).toContain(utc("2026-11-08T00:00:00Z"));
      expect(screen.getAllByText(utc("2026-11-08T00:00:00Z"), { selector: "time" })[0]).toHaveAttribute("datetime", "2026-11-08T00:00:00Z");
    });

    test("shows the default date of a category that has not started", () => {
      renderSection(migrationStatusTemplate("notStarted"), "EventLog");

      expect(rowText("Copies from")).toBe(`Chosen when it starts (default ${utc("2026-11-04T00:00:00Z")})`);
      expect(rowText("Progress")).toBeNull();
    });

    test("shows that a category abandoned before it started copies nothing", () => {
      const status = migrationStatusTemplate("notStarted");
      precondition.applyCategoryAction(status, "EventLog", "abandon", "2026-11-18T03:00:00Z");
      renderSection(status, "EventLog");

      expect(rowText("Copies from")).toBe("Nothing: abandoned before it started");
      expect(rowText("Progress")).toBeNull();
    });

    test("shows no start date", () => {
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { lower_bound: "none", copies_from: null, accepts_no_lower_bound: true } }), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Copies from")).toBe("No start date: everything RavenDB still holds");
      expect(rowText("Progress")).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}, continuing until RavenDB has nothing older.`);
    });
  });

  describe("progress", () => {
    test("reads as dates while copying", () => {
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Progress")).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}, stopping at ${utc("2026-11-08T00:00:00Z")}.`);
    });

    test("says a paused category past its date is Done when it is resumed", () => {
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { copies_from: "2026-11-16T00:00:00Z" } }, "paused"), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Progress")).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}. Done when it is resumed.`);
    });

    test("says the category is Done when the copy next runs once the date is passed", () => {
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { copies_from: "2026-11-16T00:00:00Z" } }), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Progress")).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")}. Done when the copy next runs.`);
    });

    test("starts with the newest rows before the first batch", () => {
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { copied_back_to: null } }), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Progress")).toBe("Starting with the newest rows.");
    });

    test("says how far a Done category copied", () => {
      renderSection(migrationStatusTemplate("copying"), "EventLog");

      expect(rowText("Progress")).toBe(`Copied back to ${utc("2026-11-04T00:00:20Z")}.`);
    });

    test("says how far an abandoned category copied", () => {
      renderSection(migrationStatusTemplate("finished"), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Progress")).toBe(`Copied back to ${utc("2026-11-15T09:27:51Z")} before it was abandoned.`);
    });
  });

  describe("who can change it", () => {
    test("an administrator gets a Change date button named after the category", () => {
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages");

      expect(screen.getByRole("button", { name: "Change date for Archived and resolved failed messages" })).toHaveTextContent("Change date");
    });

    test("a reader sees a sentence and no button", () => {
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages", { changeAllowed: false });

      expect(screen.getByText("Only administrators can change this date.")).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Change date/ })).not.toBeInTheDocument();
    });

    test.each([
      ["categoryAbandoned", "This category is abandoned, so its date can no longer change."],
      ["categoryFailed", "This category is Failed and cannot be retried, so its date can no longer change."],
      ["somethingNew", "This date cannot be changed now."],
    ])("a %s lock shows its sentence on the card", (lock, sentence) => {
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { changeable: false, lock_reason: lock, earliest: null, latest: null } }), "ArchivedAndResolvedFailedMessages", { changeAllowed: false });

      expect(screen.getByText(sentence)).toBeInTheDocument();
      expect(screen.queryByText("Only administrators can change this date.")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Change date/ })).not.toBeInTheDocument();
    });

    test.each([
      ["a finished migration", "finished" as const],
      ["a cancelling migration", "cancelling" as const],
      ["a category that has not started", "notStarted" as const],
    ])("%s leaves the lock sentence to the rest of the page", (_name, template) => {
      renderSection(migrationStatusTemplate(template), "EventLog");

      expect(screen.queryByText(/date can no longer change|Its start sets the date/)).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: /Change date/ })).not.toBeInTheDocument();
    });
  });

  test("renders no date section without a copy range", () => {
    const store = loadStatus(migrationStatusTemplate("finished"));
    for (const categoryId of ["UnresolvedFailedMessages", "GroupComments", "RetryBatchHistory"]) {
      const { unmount } = render(CategoryRow, { props: { category: store.response!.categories.find((row) => row.category_id === categoryId)! } });

      expect(screen.queryByText("Copies from")).not.toBeInTheDocument();
      unmount();
    }
  });

  test("moves focus to the card heading when the change removes the button", async () => {
    const driver = makeDriverForTests();
    await driver.setUp(precondition.hasDataMigrationCopying());
    await driver.setUp(precondition.hasDataMigrationCopiesFromRefused({ status: 200, outcome: "changed", lockAs: "copyFinished" }));
    await useDataMigrationStore().refresh();
    render(Host, { props: { categoryId: "ArchivedAndResolvedFailedMessages" } });
    const user = userEvent.setup();

    await user.click(screen.getByRole("button", { name: "Change date for Archived and resolved failed messages" }));
    await fireEvent.update(screen.getByLabelText("Date (UTC)"), "2026-11-12");
    await user.click(screen.getByRole("button", { name: "Change date" }));

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Archived and resolved failed messages" })));
    expect(screen.queryByRole("button", { name: /Change date for/ })).not.toBeInTheDocument();
  });

  test.each([
    ["Close", (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByText("Close", { selector: ".modal-footer .button-text" }).closest("button")!)],
    ["Escape", (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
  ])("moves focus to the card heading when %s closes a dialog whose category locked", async (_name, close) => {
    const store = loadStatus(migrationStatusTemplate("copying"));
    render(Host, { props: { categoryId: "ArchivedAndResolvedFailedMessages" } });
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Change date for Archived and resolved failed messages" }));

    store.response = normalizeMigrationStatus(precondition.lockMigrationCategory(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages", "categoryAbandoned", "2026-11-18T03:00:00Z"));
    await screen.findByText("Close", { selector: ".modal-footer .button-text" });
    await close(user);

    await waitFor(() => expect(document.activeElement).toBe(screen.getByRole("heading", { name: "Archived and resolved failed messages" })));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });
});
