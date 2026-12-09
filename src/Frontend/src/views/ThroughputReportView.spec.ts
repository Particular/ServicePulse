import { describe, expect, test } from "vitest";
import * as precondition from "../../test/preconditions";
import { createTestingPinia } from "@pinia/testing";
import { Transport } from "@/views/throughputreport/transport";
import { makeDriverForTests, render, screen, userEvent, waitFor } from "@component-test-utils";
import type { Driver } from "../../test/driver";
import { disableMonitoring } from "../../test/drivers/vitest/setup";
import makeRouter from "@/router";
import { flushPromises, RouterLinkStub } from "@vue/test-utils";
import ThroughputReportView from "@/views/ThroughputReportView.vue";
import { serviceControlWithThroughput } from "@/views/throughputreport/serviceControlWithThroughput";
import { setActivePinia } from "pinia";
import ToastContainer from "@/components/toast/ToastContainer.vue";

describe("EndpointsView tests", () => {
  async function setup() {
    const driver = makeDriverForTests();
    setActivePinia(createTestingPinia({ stubActions: false }));

    await driver.setUp(serviceControlWithThroughput);

    return driver;
  }

  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  async function renderComponent(transport: Transport = Transport.MSMQ, preSetup: (driver: Driver) => Promise<void> = () => Promise.resolve()) {
    disableMonitoring();

    const driver = await setup();
    await preSetup(driver);

    const el = document.createElement("div");
    el.id = "modalDisplay";
    document.body.appendChild(el);

    render(ToastContainer);
    const { debug } = render(ThroughputReportView, {
      container: document.body,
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

  async function enabledDownloadReportButton() {
    return await waitFor(() => {
      const button = screen.getByRole("button", { name: /Download Report/i });
      expect(button).toBeEnabled();
      return button;
    });
  }

  describe("when minimum requirements", () => {
    test("are met", async () => {
      await renderComponent(Transport.AmazonSQS, async (driver) => {
        await driver.setUp(precondition.hasLicensingReportAvailable());
      });

      expect(screen.queryByText(/the minimum version of servicecontrol required to enable the usage feature is/i)).not.toBeInTheDocument();
    });

    test("are not met, requirements warning is displayed", async () => {
      await renderComponent(Transport.AmazonSQS, async (driver) => {
        await driver.setUp(precondition.hasServiceControlMainInstance("1.0.0"));
        await driver.setUp(precondition.hasLicensingReportAvailable());
      });

      expect(screen.getByText(/the minimum version of servicecontrol required to enable the usage feature is/i)).toBeInTheDocument();
    });
  });

  describe("when report", () => {
    test("is available", async () => {
      await renderComponent(Transport.AmazonSQS, async (driver) => {
        await driver.setUp(precondition.hasLicensingReportAvailable());
      });
      expect(await enabledDownloadReportButton()).toBeEnabled();
    });

    test("is unavailable", async () => {
      const reason = "report testing that is not available";
      await renderComponent(Transport.AmazonSQS, async (driver) => {
        await driver.setUp(precondition.hasLicensingReportAvailable({ report_can_be_generated: false, reason: reason }));
      });

      expect(await screen.findByText(reason)).toBeInTheDocument();
      expect(screen.getByRole("button", { name: /Download Report/i })).toBeDisabled();
    });
  });

  describe("when download report is clicked", () => {
    test("and no warnings, download happens", async () => {
      URL.createObjectURL = () => "";
      const fileName = "hello_john.json";

      await renderComponent(Transport.AmazonSQS, async (driver) => {
        await driver.setUp(precondition.hasLicensingReportAvailable());
        await driver.setUp(precondition.hasLicensingEndpoints([{ name: "foo", name_hash: "", is_known_endpoint: false, user_indicator: "something", max_daily_throughput: 0 }]));
        driver.mockEndpoint(`${window.defaultConfig.service_control_url}licensing/report/file`, {
          body: {},
          headers: {
            "Content-Disposition": `attachment; filename="${fileName}"`,
          },
        });
      });

      const use = userEvent.setup();

      await use.click(await enabledDownloadReportButton());
      expect((await screen.findAllByText(new RegExp(`Please email '${fileName}' to your Particular account manager.`))).length).toBeGreaterThanOrEqual(1);
    });

    test("and there are warnings, dialog is displayed", async () => {
      await renderComponent(Transport.AmazonSQS, async (driver) => {
        await driver.setUp(precondition.hasLicensingReportAvailable());
        await driver.setUp(precondition.hasLicensingEndpoints([{ name: "foo", name_hash: "", is_known_endpoint: false, user_indicator: "", max_daily_throughput: 0 }]));
      });

      const use = userEvent.setup();

      await use.click(await enabledDownloadReportButton());
      expect(await screen.findByText("Not all endpoints/queues have an Endpoint Type set.")).toBeInTheDocument();
    });
  });
});
