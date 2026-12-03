import { describe, expect, test } from "vitest";
import * as precondition from "../../../test/preconditions";
import { minimumSCVersionForThroughput } from "@/views/throughputreport/isThroughputSupported";
import { createTestingPinia } from "@pinia/testing";
import { Transport } from "@/views/throughputreport/transport";
import { makeDriverForTests, render, screen } from "@component-test-utils";
import type { Driver } from "../../../test/driver";
import { disableMonitoring } from "../../../test/drivers/vitest/setup";
import SetupView from "./SetupView.vue";
import type { ConnectionSettingsTestResult } from "@/resources/ConnectionTestResults";
import makeRouter from "@/router";
import { flushPromises, RouterLinkStub } from "@vue/test-utils";
import { serviceControlWithThroughput } from "@/views/throughputreport/serviceControlWithThroughput";
import { setActivePinia } from "pinia";

describe("SetupView tests", () => {
  async function setup() {
    const driver = makeDriverForTests();
    setActivePinia(createTestingPinia({ stubActions: false }));

    await driver.setUp(serviceControlWithThroughput);

    return driver;
  }

  async function renderComponent(transport: Transport = Transport.MSMQ, preSetup: (driver: Driver) => Promise<void> = () => Promise.resolve()) {
    const driver = await setup();

    await driver.setUp(
      precondition.hasLicensingSettingTest({
        transport,
        audit_connection_result: <ConnectionSettingsTestResult>{
          connection_successful: true,
          connection_error_messages: [],
          diagnostics: "Audit diagnostics",
        },
        monitoring_connection_result: <ConnectionSettingsTestResult>{
          connection_successful: true,
          connection_error_messages: [],
          diagnostics: "Monitoring diagnostics",
        },
        broker_connection_result: <ConnectionSettingsTestResult>{
          connection_successful: true,
          connection_error_messages: [],
          diagnostics: "Broker diagnostics",
        },
      })
    );

    await preSetup(driver);

    const { debug } = render(SetupView, {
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

  describe("when minimum requirements", () => {
    test("are met", async () => {
      disableMonitoring();

      await renderComponent();

      expect(screen.queryByText(/the minimum version of servicecontrol required to enable the usage feature is \./i)).not.toBeInTheDocument();
    });

    test("are not met, requirements warning is displayed", async () => {
      disableMonitoring();

      await renderComponent(Transport.MSMQ, async (driver) => {
        await driver.setUp(precondition.hasServiceControlMainInstance("1.0.0"));
      });

      expect(screen.getByText(/the minimum version of servicecontrol required to enable the usage feature is \./i)).toBeInTheDocument();
    });
  });

  describe("when not a broker", () => {
    test("without monitoring", async () => {
      disableMonitoring();
      await renderComponent();

      expect(await screen.findByText(/Successfully connected to Audit instance/i)).toBeInTheDocument();
      expect(screen.queryByText(/Successfully connected to Monitoring/i)).not.toBeInTheDocument();
    });

    test("with monitoring", async () => {
      await renderComponent(Transport.MSMQ, async (driver) => {
        await driver.setUp(precondition.serviceControlWithMonitoring);
        await driver.setUp(precondition.hasServiceControlMainInstance(minimumSCVersionForThroughput));
        await driver.setUp(
          precondition.hasLicensingSettingTest({
            transport: Transport.MSMQ,
            audit_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: true,
              connection_error_messages: [],
              diagnostics: "Audit diagnostics",
            },
            monitoring_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: true,
              connection_error_messages: [],
              diagnostics: "Monitoring diagnostics",
            },
            broker_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: true,
              connection_error_messages: [],
              diagnostics: "Broker diagnostics",
            },
          })
        );
      });

      expect(await screen.findByText(/Successfully connected to Audit/i)).toBeInTheDocument();
      expect(await screen.findByText(/Successfully connected to Monitoring/i)).toBeInTheDocument();
    });
  });

  describe.each([
    [Transport.MSMQ, "MSMQ"],
    [Transport.AzureStorageQueue, "Azure Storage Queue"],
    [Transport.LearningTransport, "Learning Transport"],
    [Transport.IBMMQ, "IBM MQ"],
    [Transport.GooglePubSub, "Google Cloud Pub/Sub"],
  ])("when %s, which has no broker throughput query", (transport, transportName) => {
    test("displays the sources for usage data instead of a broker connection", async () => {
      disableMonitoring();
      await renderComponent(transport, async (driver) => {
        await driver.setUp(
          precondition.hasLicensingSettingTest({
            transport,
            audit_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: true,
              connection_error_messages: [],
              diagnostics: "Audit diagnostics",
            },
            monitoring_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: true,
              connection_error_messages: [],
              diagnostics: "Monitoring diagnostics",
            },
            broker_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: false,
              connection_error_messages: [],
              diagnostics: "",
            },
          })
        );
      });

      expect(await screen.findByText(/Successfully connected to Audit instance/i)).toBeInTheDocument();
      expect(screen.getByText(/ServiceControl does not collect usage data directly from the broker for this transport/i)).toBeInTheDocument();
      expect(screen.queryByText(new RegExp(`The connection to ${transportName} was not successful`, "i"))).not.toBeInTheDocument();
    });
  });

  describe("when a broker", () => {
    test("display success", async () => {
      disableMonitoring();
      await renderComponent(Transport.AmazonSQS);

      expect(await screen.findByText(/Successfully connected to Amazon SQS for usage collection/i)).toBeInTheDocument();
    });

    test("display failure", async () => {
      disableMonitoring();
      await renderComponent(Transport.AmazonSQS, async (driver) => {
        await driver.setUp(
          precondition.hasLicensingSettingTest({
            transport: Transport.AmazonSQS,
            audit_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: true,
              connection_error_messages: [],
              diagnostics: "Audit diagnostics",
            },
            monitoring_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: true,
              connection_error_messages: [],
              diagnostics: "Monitoring diagnostics",
            },
            broker_connection_result: <ConnectionSettingsTestResult>{
              connection_successful: false,
              connection_error_messages: [],
              diagnostics: "Broker diagnostics",
            },
          })
        );
      });

      expect(await screen.findByText(/The connection to Amazon SQS was not successful/i)).toBeInTheDocument();
    });
  });
});
