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
  const value = screen.queryByText(label, { selector: "dt" })?.nextElementSibling?.querySelector("span");
  return value ? visibleText(value) : null;
}

function visibleText(element: Element) {
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll(".visually-hidden").forEach((hidden) => hidden.remove());
  return copy.textContent!.replace(/\s+/g, " ").trim();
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
    useTimestampZone().zone.value = "local";
    document.getElementById("modalDisplay")?.remove();
  });

  describe("copies from", () => {
    test("shows the stored date", () => {
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Date range")).toBe(`Today → ${utc("2026-11-08T00:00:00Z")}`);
      expect(screen.getAllByText(utc("2026-11-08T00:00:00Z"), { selector: "time" })[0]).toHaveAttribute("datetime", "2026-11-08T00:00:00Z");
    });

    test('reads the arrow as "to" for screen readers', () => {
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages");

      const value = screen.getByText("Date range", { selector: "dt" }).nextElementSibling!.querySelector(".copies-from-value")!;
      expect(value.querySelector('[aria-hidden="true"]')).toHaveTextContent("→");
      expect(value.querySelector(".visually-hidden")).toHaveTextContent(/^to$/);
    });

    test("shows the default date of a category that has not started", () => {
      renderSection(migrationStatusTemplate("notStarted"), "EventLog");

      expect(rowText("Date range")).toBe(`Chosen when it starts (default ${utc("2026-11-04T00:00:00Z")})`);
      expect(rowText("Progress")).toBeNull();
    });

    test("shows that a category abandoned before it started copies nothing", () => {
      const status = migrationStatusTemplate("notStarted");
      precondition.applyCategoryAction(status, "EventLog", "abandon", "2026-11-18T03:00:00Z");
      renderSection(status, "EventLog");

      expect(rowText("Date range")).toBe("Nothing: abandoned before it started");
      expect(rowText("Progress")).toBeNull();
    });

    test("shows All data without a start date", () => {
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { lower_bound: "none", copies_from: null, accepts_no_lower_bound: true } }), "ArchivedAndResolvedFailedMessages");

      expect(rowText("Date range")).toBe("All data");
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

      expect(rowText("Progress")).toBe("Starting with the newest records.");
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
    test("an administrator gets a Change button named after the category", () => {
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages");

      expect(screen.getByRole("button", { name: "Change date for Archived and resolved failed messages" })).toHaveTextContent(/^Change$/);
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

      expect(screen.queryByText("Date range")).not.toBeInTheDocument();
      unmount();
    }
  });

  describe("changing the date", () => {
    const changeButton = () => screen.getByRole("button", { name: "Change date for Archived and resolved failed messages" });
    const dateField = (zone = "UTC") => screen.getByLabelText(`Start date for Archived and resolved failed messages (${zone})`) as HTMLInputElement;
    const heading = () => screen.getByRole("heading", { name: "Archived and resolved failed messages" });

    async function renderWithServer(copiesFromEndpoint?: Parameters<ReturnType<typeof makeDriverForTests>["setUp"]>[0]) {
      const driver = makeDriverForTests();
      await driver.setUp(precondition.hasDataMigrationCopying());
      const { requests } = await driver.setUp(precondition.hasDataMigrationCopiesFromChanges());
      if (copiesFromEndpoint) {
        await driver.setUp(copiesFromEndpoint);
      }
      await useDataMigrationStore().refresh();
      render(Host, { props: { categoryId: "ArchivedAndResolvedFailedMessages" } });
      return { requests, user: userEvent.setup() };
    }

    test("Change opens a date field on the stored day and focuses it", async () => {
      const { user } = await renderWithServer();

      await user.click(changeButton());

      expect(dateField()).toHaveValue("2026-11-08");
      expect(document.activeElement).toBe(dateField());
      expect(screen.queryByRole("button", { name: /^Change date for / })).not.toBeInTheDocument();
    });

    test("Save stays disabled until another day is picked", async () => {
      const { user } = await renderWithServer();
      await user.click(changeButton());

      expect(screen.getByRole("button", { name: "Save" })).toBeDisabled();
      await fireEvent.update(dateField(), "2026-11-12");
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });

    test.each([
      ["Cancel", (user: ReturnType<typeof userEvent.setup>) => user.click(screen.getByRole("button", { name: "Cancel" }))],
      ["Escape", (user: ReturnType<typeof userEvent.setup>) => user.keyboard("{Escape}")],
    ])("%s closes the editor without sending and returns focus to Change", async (_name, close) => {
      const { user, requests } = await renderWithServer();
      await user.click(changeButton());
      await fireEvent.update(dateField(), "2026-11-12");

      await close(user);

      expect(screen.queryByLabelText(/^Start date for /)).not.toBeInTheDocument();
      expect(document.activeElement).toBe(changeButton());
      expect(requests).toEqual([]);
    });

    test.each([
      ["UTC", "utc" as const, "UTC", "2026-11-12T00:00:00Z"],
      ["local time", "local" as const, "local time", new Date(2026, 10, 12).toISOString().replace(".000Z", "Z")],
    ])("Save sends midnight %s of the picked day as a UTC instant", async (_name, zone, zoneText, expected) => {
      useTimestampZone().zone.value = zone;
      const { user, requests } = await renderWithServer();
      await user.click(changeButton());

      await fireEvent.update(dateField(zoneText), "2026-11-12");
      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(requests).toEqual([{ categoryId: "ArchivedAndResolvedFailedMessages", body: { copies_from: expected } }]));
      await waitFor(() => expect(document.activeElement).toBe(changeButton()));
      expect(screen.queryByLabelText(/^Start date for /)).not.toBeInTheDocument();
    });

    test("offers All data only when ServiceControl accepts no lower bound", async () => {
      const user = userEvent.setup();
      renderSection(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages");
      await user.click(changeButton());

      expect(screen.queryByRole("checkbox", { name: "All data" })).not.toBeInTheDocument();
    });

    test("All data turns off the date field and allows Save", async () => {
      const user = userEvent.setup();
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { accepts_no_lower_bound: true } }), "ArchivedAndResolvedFailedMessages");
      await user.click(changeButton());

      await user.click(screen.getByRole("checkbox", { name: "All data" }));

      expect(dateField()).toBeDisabled();
      expect(screen.getByRole("button", { name: "Save" })).toBeEnabled();
    });

    test("focuses All data on open when it is the stored choice", async () => {
      const user = userEvent.setup();
      renderSection(withCategory("ArchivedAndResolvedFailedMessages", { copy_range: { lower_bound: "none", copies_from: null, accepts_no_lower_bound: true } }), "ArchivedAndResolvedFailedMessages");

      await user.click(changeButton());

      expect(document.activeElement).toBe(screen.getByRole("checkbox", { name: "All data" }));
      await user.keyboard("{Escape}");
      expect(document.activeElement).toBe(changeButton());
    });

    test("a refusal shows under the field and keeps the editor open", async () => {
      const reason = "ArchivedAndResolvedFailedMessages can copy from 2026-11-11T00:00:00Z at the earliest.";
      const { user } = await renderWithServer(precondition.hasDataMigrationCopiesFromRefused({ status: 400, outcome: "invalidCopiesFrom", reason }));
      await user.click(changeButton());
      await fireEvent.update(dateField(), "2026-11-12");

      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(screen.getByText(reason)).toBeInTheDocument());
      expect(dateField()).toHaveAttribute("aria-invalid", "true");
      expect(document.activeElement).toBe(dateField());
    });

    test("moves focus to the card heading when the change removes the button", async () => {
      const { user } = await renderWithServer(precondition.hasDataMigrationCopiesFromRefused({ status: 200, outcome: "changed", lockAs: "copyFinished" }));
      await user.click(changeButton());
      await fireEvent.update(dateField(), "2026-11-12");

      await user.click(screen.getByRole("button", { name: "Save" }));

      await waitFor(() => expect(document.activeElement).toBe(heading()));
      expect(screen.queryByRole("button", { name: /Change date for/ })).not.toBeInTheDocument();
    });

    test("closes the editor and moves focus to the card heading when the category locks", async () => {
      const store = loadStatus(migrationStatusTemplate("copying"));
      render(Host, { props: { categoryId: "ArchivedAndResolvedFailedMessages" } });
      const user = userEvent.setup();
      await user.click(changeButton());

      store.response = normalizeMigrationStatus(precondition.lockMigrationCategory(migrationStatusTemplate("copying"), "ArchivedAndResolvedFailedMessages", "categoryAbandoned", "2026-11-18T03:00:00Z"));

      await waitFor(() => expect(document.activeElement).toBe(heading()));
      expect(screen.queryByLabelText(/^Start date for /)).not.toBeInTheDocument();
    });
  });
});
