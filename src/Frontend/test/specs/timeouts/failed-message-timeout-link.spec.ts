import { expect } from "vitest";
import { test, describe } from "../../drivers/vitest/driver";
import type { Driver } from "../../driver";
import * as precondition from "../../preconditions";
import { configure, waitFor, screen } from "@testing-library/vue";
import type Message from "@/resources/Message";

// The mocked requests settle quickly, but CI machines can be slow.
configure({ asyncUtilTimeout: 5000 });

const groupId = "group-1";
const messageId = "message-1";
const timeoutId = "3f6c1b0e-5a1d-4e0f-9c52-0d7e8a6b21c4";

async function openFailedMessage(driver: Driver, headers: { key: string; value: string }[]) {
  await driver.setUp(precondition.serviceControlWithMonitoring);
  await driver.setUp(precondition.hasFailedMessage({ withGroupId: groupId, withMessageId: messageId, withContentType: "application/json", withBody: {} }));
  driver.mockEndpoint(`${window.defaultConfig.service_control_url}messages/search/${messageId}`, {
    body: [
      <Message>{
        id: groupId,
        message_id: messageId,
        message_type: "Sales.BuyersRemorseTimeout",
        headers,
        sending_endpoint: { name: "Sales", host_id: "h", host: "m" },
        receiving_endpoint: { name: "Sales", host_id: "h", host: "m" },
        status: "failed",
      },
    ],
  });
  await driver.goTo(`/messages/${groupId}`);
}

describe("FEATURE: Link from a failed saga timeout message to its timeout", () => {
  test("EXAMPLE: A failed message with the timeout ID header links to the timeout details", async ({ driver }) => {
    await driver.setUp(precondition.hasTimeoutProtocol());
    await openFailedMessage(driver, [{ key: "NServiceBus.SagaTimeouts.TimeoutId", value: timeoutId }]);

    const link = await screen.findByRole("link", { name: "View timeout" }, { timeout: 5000 });
    expect(link).toHaveAttribute("href", expect.stringContaining(`/timeouts/${timeoutId}`));
  });

  test("EXAMPLE: A failed message without the header has no link", async ({ driver }) => {
    await driver.setUp(precondition.hasTimeoutProtocol());
    await openFailedMessage(driver, [{ key: "NServiceBus.MessageId", value: messageId }]);

    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sales.BuyersRemorseTimeout"));
    expect(screen.queryByRole("link", { name: "View timeout" })).toBeNull();
  });

  test("EXAMPLE: No link when ServiceControl does not report the protocol", async ({ driver }) => {
    await driver.setUp(precondition.hasNoTimeoutProtocol);
    await openFailedMessage(driver, [{ key: "NServiceBus.SagaTimeouts.TimeoutId", value: timeoutId }]);

    await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Sales.BuyersRemorseTimeout"));
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(screen.queryByRole("link", { name: "View timeout" })).toBeNull();
  });
});
