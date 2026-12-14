import { describe, expect, test } from "vitest";
import { render, screen, userEvent } from "@component-test-utils";
import { createMemoryHistory, createRouter } from "vue-router";
import { h } from "vue";
import EventLogItem from "@/components/EventLogItem.vue";
import { Severity, type default as EventLogItemType } from "@/resources/EventLogItem";
import routeLinks from "@/router/routeLinks";

function migrationEvent(eventType: string, description: string, severity = Severity.Info): EventLogItemType {
  return {
    id: `EventLogItem/Migration/${eventType}/7d0f6c1e-0b8a-4f31-9a55-2f0d6f1d9c11`,
    description,
    severity,
    raised_at: "2026-11-18T02:15:42Z",
    related_to: [],
    category: "Migration",
    event_type: eventType,
  };
}

async function renderEvent(eventLogItem: EventLogItemType) {
  const page = { render: () => h("div") };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: page },
      { path: routeLinks.dataMigration, component: page },
    ],
  });
  await router.push("/");
  const view = render(EventLogItem, { props: { eventLogItem }, global: { plugins: [router] } });
  return { ...view, router };
}

describe("EventLogItem", () => {
  test.each([
    ["MigrationPaused", "The background data migration was paused.", Severity.Info],
    ["MigrationCancelled", "The background data migration was cancelled.", Severity.Warning],
    [
      "MigrationCopiesFromChanged",
      "The background data migration of EventLog copies from 2026-11-04 00:00:00 UTC instead of 2026-11-04 01:12:46 UTC. The copy continues further back from where it reached. EventLog was Done and copies again.",
      Severity.Info,
    ],
  ])("shows the database icon for the %s migration event", async (eventType, description, severity) => {
    const { container } = await renderEvent(migrationEvent(eventType, description, severity));

    expect(screen.getByText(description)).toBeInTheDocument();
    expect(container.querySelector('[data-icon="database"]')).not.toBeNull();
    expect(container.querySelector(".pa-redirect-source")).toBeNull();
  });

  test("opens the data migration page from a migration event", async () => {
    const description = "The background data migration of ArchivedAndResolvedFailedMessages copies from 2026-11-10 00:00:00 UTC instead of 2026-11-08 01:40:03 UTC. Rows already copied from before 2026-11-10 00:00:00 UTC stay in SQL.";
    const { router } = await renderEvent(migrationEvent("MigrationCopiesFromChanged", description));

    await userEvent.setup().click(screen.getByText(description));

    await router.isReady();
    expect(router.currentRoute.value.path).toBe(routeLinks.dataMigration);
  });
});
