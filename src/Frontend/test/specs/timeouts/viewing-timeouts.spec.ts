import { test, describe } from "../../drivers/vitest/driver";
import { expect } from "vitest";
import * as precondition from "../../preconditions";
import { configure, waitFor, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { endpointFilter, sagaTypeFilter, timeoutGroups, timeoutRows, timeoutsCount, timeoutTab, timeoutTypeFilter } from "./questions/timeoutsOverview";

// The mocked requests settle quickly, but CI machines can be slow.
configure({ asyncUtilTimeout: 5000 });

const sample = () => [
  precondition.createTimeout({ status: "pending", endpointName: "Sales", sagaType: "Sales.Sagas.OrderPolicy, Sales", timeoutType: "BuyersRemorseTimeout" }),
  precondition.createTimeout({ status: "pending", endpointName: "Billing", sagaType: "Billing.Sagas.InvoicePolicy, Billing", timeoutType: "PaymentReminderTimeout" }),
  precondition.createTimeout({ status: "overdue", endpointName: "Billing", sagaType: "Billing.Sagas.InvoicePolicy, Billing", timeoutType: "PaymentReminderTimeout" }),
  precondition.createTimeout({ status: "failed", endpointName: "Shipping", sagaType: "Shipping.Sagas.ShipmentPolicy, Shipping", timeoutType: "ShipmentDelayedTimeout", pendingOperation: precondition.createPendingOperation("op-1") }),
];

describe("FEATURE: Timeouts overview", () => {
  describe("RULE: Tabs show the timeouts by status with their counts", () => {
    test("EXAMPLE: The pending tab is the default and every tab shows its count", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(sample()));

      await driver.goTo("/timeouts");

      await waitFor(() => expect(timeoutRows()).toHaveLength(2));
      expect(timeoutTab("Pending (2)")).toHaveAttribute("aria-selected", "true");
      await waitFor(() => {
        expect(timeoutTab("Overdue (1)")).toBeInTheDocument();
        expect(timeoutTab("Failed (1)")).toBeInTheDocument();
        expect(timeoutTab("All (4)")).toBeInTheDocument();
      });
    });

    test("EXAMPLE: Selecting the failed tab lists failed timeouts and marks pending operations", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(sample()));

      await driver.goTo("/timeouts");
      await waitFor(() => expect(timeoutRows()).toHaveLength(2));
      await userEvent.click(timeoutTab(/^Failed/));

      await waitFor(() => expect(timeoutRows()).toHaveLength(1));
      expect(within(timeoutRows()[0]).getByText("ShipmentDelayedTimeout")).toBeInTheDocument();
      expect(within(timeoutRows()[0]).getByText("Operation pending")).toBeInTheDocument();
    });

    test("EXAMPLE: The all tab labels finished timeouts and shows placeholders for omitted fields", async ({ driver }) => {
      const finished = (status: "canceled" | "triggered" | "sagaCompleted", timeoutType?: string) =>
        precondition.createTimeout({ status, canManage: false, cannotManageReason: "The timeout is not pending", timeoutType, ...(timeoutType ? {} : { dueUtc: undefined, requestedUtc: undefined }) });
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts([finished("sagaCompleted", "CompletedTimeout"), finished("triggered", "TriggeredTimeout"), finished("canceled")]));

      await driver.goTo("/timeouts?status=all");

      await waitFor(() => expect(timeoutRows()).toHaveLength(3));
      expect(within(timeoutRows()[0]).getByText("Saga completed")).toBeInTheDocument();
      expect(within(timeoutRows()[1]).getByText("Triggered")).toBeInTheDocument();
      const canceled = within(timeoutRows()[2]);
      expect(canceled.getByText("Canceled")).toBeInTheDocument();
      expect(canceled.getByText("Unknown timeout type")).toBeInTheDocument();
      expect(canceled.getByText("Not reported")).toBeInTheDocument();
    });

    test("EXAMPLE: The all tab lists every timeout", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(sample()));

      await driver.goTo("/timeouts?status=all");

      await waitFor(() => expect(timeoutRows()).toHaveLength(4));
      expect(timeoutsCount()).toBe("Showing 4 of 4 timeouts");
    });
  });

  describe("RULE: Filters narrow the list", () => {
    test("EXAMPLE: Filtering by endpoint", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(sample()));

      await driver.goTo("/timeouts?status=all");
      await waitFor(() => expect(timeoutRows()).toHaveLength(4));
      await waitFor(() => expect(within(endpointFilter()).getByRole("option", { name: "Billing (2)" })).toBeInTheDocument());

      await userEvent.selectOptions(endpointFilter(), "Billing");

      await waitFor(() => expect(timeoutRows()).toHaveLength(2));
    });

    test("EXAMPLE: Filtering by saga type", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(sample()));

      await driver.goTo("/timeouts?status=all");
      await waitFor(() => expect(within(sagaTypeFilter()).getByRole("option", { name: /OrderPolicy/ })).toBeInTheDocument());

      await userEvent.selectOptions(sagaTypeFilter(), "Sales.Sagas.OrderPolicy, Sales");

      await waitFor(() => expect(timeoutRows()).toHaveLength(1));
    });

    test("EXAMPLE: Filtering by timeout type, with no match", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(sample()));

      await driver.goTo("/timeouts?status=all");
      await waitFor(() => expect(timeoutRows()).toHaveLength(4));

      await userEvent.type(timeoutTypeFilter(), "Remorse");
      await waitFor(() => expect(timeoutRows()).toHaveLength(1));

      await userEvent.clear(timeoutTypeFilter());
      await userEvent.type(timeoutTypeFilter(), "nothing");
      await waitFor(() => expect(screen.getByRole("note", { name: "timeouts-empty" })).toHaveTextContent("No timeouts match the filters"));
    });
  });

  describe("RULE: Grouping shows counts that apply a filter", () => {
    test("EXAMPLE: Group by endpoint", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(sample()));

      await driver.goTo("/timeouts?status=all");
      await waitFor(() => expect(timeoutRows()).toHaveLength(4));
      expect(timeoutGroups()).toBeNull();

      await userEvent.click(screen.getByRole("button", { name: "Group by Endpoint" }));
      const groups = await waitFor(() => {
        const list = timeoutGroups();
        expect(list).not.toBeNull();
        return list!;
      });
      expect(within(groups).getByRole("button", { name: /Billing\s+2/ })).toBeInTheDocument();

      await userEvent.click(within(groups).getByRole("button", { name: /Shipping\s+1/ }));
      await waitFor(() => expect(timeoutRows()).toHaveLength(1));
    });
  });

  describe("RULE: The list is paged", () => {
    test("EXAMPLE: More than one page shows the total and pagination", async ({ driver }) => {
      const many = Array.from({ length: 45 }, (_, i) => precondition.createTimeout({ status: "pending", timeoutType: `Timeout${i}` }));
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts(many));

      await driver.goTo("/timeouts");

      await waitFor(() => expect(timeoutRows()).toHaveLength(20));
      expect(timeoutsCount()).toBe("Showing 20 of 45 timeouts");

      await userEvent.click(screen.getByRole("button", { name: "Page 3" }));
      await waitFor(() => expect(timeoutRows()).toHaveLength(5));
    });
  });

  describe("RULE: An empty or unavailable component is explained", () => {
    test("EXAMPLE: No timeouts", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeouts([]));

      await driver.goTo("/timeouts");

      await waitFor(() => expect(screen.getByRole("note", { name: "timeouts-empty" })).toHaveTextContent("No pending timeouts"));
    });

    test("EXAMPLE: ServiceControl does not report the protocol", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasNoTimeoutProtocol);

      await driver.goTo("/timeouts");

      await waitFor(() => expect(screen.getByRole("note", { name: "timeouts-unavailable" })).toBeInTheDocument());
    });
  });
});
