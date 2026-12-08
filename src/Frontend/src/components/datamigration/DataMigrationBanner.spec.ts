import { beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen } from "@component-test-utils";
import { waitFor } from "@testing-library/vue";
import { defineComponent, h } from "vue";
import { createPinia, setActivePinia } from "pinia";
import DataMigrationBanner from "@/components/datamigration/DataMigrationBanner.vue";
import { useDataMigrationStore, type DataMigrationAvailability } from "@/stores/DataMigrationStore";
import { normalizeMigrationStatus } from "@/resources/DataMigration";
import { createMigrationStatusFor, type DataMigrationStatusScenario } from "../../../test/preconditions";

vi.mock("@/composables/useDataMigrationStoreAutoRefresh", async () => {
  const { useDataMigrationStore } = await import("@/stores/DataMigrationStore");
  return { default: () => ({ store: useDataMigrationStore() }) };
});

const RouterLinkAnchor = defineComponent({
  props: { to: { type: String, required: true } },
  setup(props, { slots }) {
    return () => h("a", { href: props.to }, slots.default?.());
  },
});

function renderBanner(scenario: DataMigrationStatusScenario | null, availability: DataMigrationAvailability = "available") {
  const store = useDataMigrationStore();
  store.response = scenario ? normalizeMigrationStatus(createMigrationStatusFor(scenario)) : null;
  store.availability = availability;
  const rendered = render(DataMigrationBanner, { global: { stubs: { RouterLink: RouterLinkAnchor } } });
  return { store, ...rendered };
}

const region = () => screen.getByRole("status");

describe("DataMigrationBanner", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
  });

  test("shows progress while copying and links to the page", () => {
    const { getByRole } = renderBanner("copying");

    expect(region()).toHaveTextContent("Data migration in progress");
    expect(region()).toHaveTextContent("ServiceControl is copying data from RavenDB in the background. 3 of 4 categories done.");
    expect(getByRole("link", { name: "View data migration" })).toHaveAttribute("href", "/data-migration");
    expect(document.querySelector(".banner-info")).not.toBeNull();
  });

  test("shows progress while waiting without saying it copies", () => {
    renderBanner("waiting");

    expect(region()).toHaveTextContent("Data migration in progress");
    expect(region().querySelector(".banner-text p")).toHaveTextContent(/^0 of 4 categories done\.$/);
  });

  test("asks for each category to be started or abandoned before any has started", () => {
    renderBanner("not-started");

    expect(region()).toHaveTextContent("Data migration waiting to start");
    expect(region()).toHaveTextContent("4 of 4 background categories are not started. Start or abandon them on the Data migration page.");
    expect(document.querySelector(".banner-info")).not.toBeNull();
  });

  test("names the paused categories and says RavenDB keeps deleting", () => {
    renderBanner("paused");

    expect(region()).toHaveTextContent("Data migration paused");
    expect(region()).toHaveTextContent("Archived and resolved failed messages is paused. RavenDB keeps deleting data older than its retention while a category is paused");
  });

  test("says the migration is being cancelled", () => {
    renderBanner("cancelling");

    expect(region()).toHaveTextContent("Data migration is being cancelled");
  });

  test.each(["finished", "finished-to-acknowledge"] as const)("asks the user to check the result and mark %s complete at info severity", (scenario) => {
    const { getByRole } = renderBanner(scenario);

    expect(region()).toHaveTextContent("Data migration finished");
    expect(region().querySelector(".banner-text p")).toHaveTextContent(/^Check the result and mark the migration complete on the Data migration page\.$/);
    expect(getByRole("link", { name: "View data migration" })).toHaveAttribute("href", "/data-migration");
    expect(document.querySelector(".banner-info")).not.toBeNull();
    expect(document.querySelector(".banner-warning")).toBeNull();
  });

  test("warns about Failed categories by name", () => {
    renderBanner("failed");

    expect(region()).toHaveTextContent("Data migration needs attention");
    expect(region()).toHaveTextContent("Event log and Archived and resolved failed messages are Failed. Retry or abandon them, or cancel the remaining migration.");
    expect(document.querySelector(".banner-warning")).not.toBeNull();
  });

  test("warns about a Failed category while another copies and says the copy goes on", () => {
    renderBanner("failed-while-copying");

    expect(region()).toHaveTextContent("Data migration needs attention");
    expect(region().querySelector(".banner-text p")).toHaveTextContent(/^Event log is Failed\. Abandon it, or cancel the remaining migration\. ServiceControl keeps copying the other categories in the background\.$/);
    expect(document.querySelector(".banner-warning")).not.toBeNull();
  });

  test("warns when the copier cannot reach RavenDB", () => {
    renderBanner("source-unreachable");

    expect(region()).toHaveTextContent("Data migration cannot reach RavenDB");
    expect(region()).toHaveTextContent("The background copy stopped. Resume the category to try again, or cancel the remaining migration.");
    expect(document.querySelector(".banner-warning")).not.toBeNull();
  });

  test("does not advise resuming a category while the migration is being cancelled", async () => {
    const { store } = renderBanner("source-unreachable");
    store.response!.phase = "cancelling";

    await waitFor(() => expect(region()).toHaveTextContent("Data migration is being cancelled"));
    expect(region()).not.toHaveTextContent("Resume the category");
    expect(document.querySelector(".banner-warning")).toBeNull();
  });

  test.each([
    ["no migration", "none" as const, "not-applicable" as const],
    ["an older ServiceControl", null, "unsupported" as const],
    ["no permission", null, "forbidden" as const],
    ["no answer yet", null, "unknown" as const],
  ])("is empty for %s while its live region stays mounted", (_name, scenario, availability) => {
    renderBanner(scenario, availability);

    expect(region()).toBeEmptyDOMElement();
  });

  test("swaps its content inside the same live region", async () => {
    const { store } = renderBanner("copying");
    const before = region();

    store.response = normalizeMigrationStatus(createMigrationStatusFor("paused"));
    await Promise.resolve();

    expect(region()).toBe(before);
    expect(region()).toHaveTextContent("Data migration paused");
  });
});
