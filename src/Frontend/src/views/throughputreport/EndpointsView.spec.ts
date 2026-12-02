import { describe, expect, test, vi } from "vitest";
import * as precondition from "../../../test/preconditions";
import { createTestingPinia } from "@pinia/testing";
import { Transport } from "@/views/throughputreport/transport";
import { makeDriverForTests, render, screen, userEvent } from "@component-test-utils";
import type { Driver } from "../../../test/driver";
import { disableMonitoring } from "../../../test/drivers/vitest/setup";
import makeRouter from "@/router";
import { flushPromises, RouterLinkStub } from "@vue/test-utils";
import EndpointsView from "./EndpointsView.vue";
import { serviceControlWithThroughput } from "@/views/throughputreport/serviceControlWithThroughput";
import { setActivePinia } from "pinia";
import { useThroughputStore } from "@/stores/ThroughputStore";

vi.mock("@/composables/isRouteSelected.ts", () => ({
  default: vi.fn(() => true),
}));

describe("EndpointsView tests", () => {
  async function setup(transport: Transport) {
    const driver = makeDriverForTests();
    setActivePinia(createTestingPinia({ stubActions: false }));

    await driver.setUp(serviceControlWithThroughput);
    await driver.setUp(precondition.hasLicensingSettingTest({ transport }));

    return driver;
  }

  async function renderComponent(transport: Transport = Transport.MSMQ, preSetup: (driver: Driver) => Promise<void> = () => Promise.resolve()) {
    disableMonitoring();

    const driver = await setup(transport);
    await preSetup(driver);

    const { debug } = render(EndpointsView, {
      global: {
        stubs: {
          RouterLink: RouterLinkStub,
        },
        plugins: [makeRouter()],
      },
    });
    await flushPromises();

    return { debug, driver };
  }

  test("instructions by default are not showing", async () => {
    await renderComponent();

    expect(screen.queryByText(/Show Endpoint Types meaning/i)).toBeInTheDocument();
  });

  test("show instructions", async () => {
    await renderComponent();

    const use = userEvent.setup();

    await use.click(screen.getByRole("button", { name: /Show Endpoint Types meaning/i }));

    expect(screen.queryByText(/Hide Endpoint Types meaning/i)).toBeInTheDocument();
  });

  test("broker displays the two tabs", async () => {
    await renderComponent(Transport.AmazonSQS);

    expect(await screen.findByText(/Detected Broker Queues/i)).toBeInTheDocument();
  });

  test.each([Transport.IBMMQ, Transport.GooglePubSub])("%s, which has no broker throughput query, displays only one tab", async (transport) => {
    await renderComponent(transport);
    // The tab depends on the transport from the connection test, so wait for it before checking that the tab is absent
    await vi.waitFor(() => expect(useThroughputStore().transport).toBe(transport));

    expect(screen.queryByText(/Detected Broker Queues/i)).not.toBeInTheDocument();
  });

  test("non broker displays only one tabs", async () => {
    await renderComponent();

    expect(screen.queryByText(/Detected Broker Queues/i)).not.toBeInTheDocument();
  });
});
