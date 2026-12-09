import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { render, screen, within } from "@testing-library/vue";
import { defineComponent, h, nextTick, reactive } from "vue";
import { createMemoryHistory, createRouter } from "vue-router";
import BackendChecksNotifications from "@/components/BackendChecksNotifications.vue";
import ToastContainer from "@/components/toast/ToastContainer.vue";
import { createPinia, setActivePinia } from "pinia";
import { useToastStore } from "@/stores/ToastStore";
import routeLinks from "@/router/routeLinks";

const state = vi.hoisted(() => ({
  connection: undefined as unknown as { unableToConnect: boolean | null },
  monitoring: undefined as unknown as { unableToConnect: boolean | null },
  environment: undefined as unknown as { is_compatible_with_sc: boolean | undefined; sc_version: string; minimum_supported_sc_version: string },
}));

vi.mock("@/composables/useConnectionsAndStatsAutoRefresh", () => ({
  default: () => ({ store: { connectionState: state.connection, monitoringConnectionState: state.monitoring } }),
}));
vi.mock("@/composables/useEnvironmentAndVersionsAutoRefresh", () => ({
  default: () => ({ store: { environment: state.environment } }),
}));
vi.mock("@/components/serviceControlClient", () => ({ default: { url: "http://servicecontrol:33333/api/" } }));
vi.mock("@/components/monitoring/monitoringClient", () => ({ default: { url: "http://monitoring:33633/", isMonitoringDisabled: false } }));

function renderChecks() {
  const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/:path(.*)*", component: { render: () => null } }] });
  const Host = defineComponent(() => () => [h(ToastContainer), h(BackendChecksNotifications)]);
  render(Host, { global: { plugins: [router] } });
}

describe("BackendChecksNotifications", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    state.connection = reactive({ unableToConnect: null });
    state.monitoring = reactive({ unableToConnect: null });
    state.environment = reactive({ is_compatible_with_sc: undefined, sc_version: "6.0.0", minimum_supported_sc_version: "6.1.0" });
  });

  afterEach(() => {
    useToastStore().clear();
  });

  test("shows a connection failure with a link to the connection settings", async () => {
    renderChecks();

    state.connection.unableToConnect = true;

    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Error:")).toBeInTheDocument();
    expect(within(alert).getByText("Could not connect to ServiceControl at http://servicecontrol:33333/api/.", { exact: false })).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "View connection settings" })).toHaveAttribute("href", routeLinks.configuration.connections.link);
  });

  test("replaces the failure with a success message when the connection recovers", async () => {
    renderChecks();
    state.connection.unableToConnect = true;
    await screen.findByText("Could not connect to ServiceControl", { exact: false });

    state.connection.unableToConnect = false;
    await nextTick();

    const alerts = screen.getAllByRole("alert");
    expect(alerts).toHaveLength(1);
    expect(within(alerts[0]!).getByText("Connection to ServiceControl was successful at http://servicecontrol:33333/api/.")).toBeInTheDocument();
  });

  test("does not report a successful first connection", async () => {
    renderChecks();

    state.connection.unableToConnect = false;
    state.monitoring.unableToConnect = false;
    await nextTick();

    expect(screen.queryByRole("alert")).toBeNull();
  });

  test("shows a monitoring connection failure and closes it when the connection recovers", async () => {
    renderChecks();

    state.monitoring.unableToConnect = true;
    const alert = await screen.findByRole("alert");
    expect(within(alert).getByText("Could not connect to the ServiceControl Monitoring service at http://monitoring:33633/.", { exact: false })).toBeInTheDocument();
    expect(within(alert).getByRole("link", { name: "View connection settings" })).toBeInTheDocument();

    state.monitoring.unableToConnect = false;
    await nextTick();

    expect(screen.queryByText("Could not connect to the ServiceControl Monitoring service", { exact: false })).toBeNull();
    expect(screen.getByText("Connection to ServiceControl Monitoring service was successful at http://monitoring:33633/.")).toBeInTheDocument();
  });

  test("warns about an incompatible ServiceControl version", async () => {
    renderChecks();

    state.environment.is_compatible_with_sc = false;

    expect(await screen.findByText("You are using Service Control version 6.0.0. Please, upgrade to version 6.1.0 or higher to unlock new functionality in ServicePulse.")).toBeInTheDocument();
  });
});
