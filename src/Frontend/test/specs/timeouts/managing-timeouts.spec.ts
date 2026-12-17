import { vi, expect } from "vitest";
import { createOidcMock } from "../../mocks/oidc-client-mock";

vi.mock("oidc-client-ts", () => createOidcMock());

import { test, describe } from "../../drivers/vitest/driver";
import type { Driver } from "../../driver";
import * as precondition from "../../preconditions";
import { configure, waitFor, screen, within } from "@testing-library/vue";
import userEvent from "@testing-library/user-event";
import { ApiRoutes } from "@/composables/apiRoutes";
import { actionButton, detailsPanel, dueInput, historyEntries, noticeText, payloadRegion, restrictions } from "./questions/timeoutDetails";
import { operationPolling } from "@/stores/TimeoutDetailsStore";
import { EditorView } from "@codemirror/view";
import { decodeBase64Utf8, encodeBase64Utf8 } from "@/components/timeouts/timeoutPayload";

// The mocked requests settle quickly, but CI machines can be slow.
configure({ asyncUtilTimeout: 5000 });

const timeout = precondition.createTimeoutDetails({ version: 3 });
const url = () => window.defaultConfig.service_control_url;

async function openDetails(driver: Driver, details = timeout, history: Parameters<typeof precondition.hasTimeoutDetails>[1] = []) {
  await driver.setUp(precondition.serviceControlWithMonitoring);
  const state = await driver.setUp(precondition.hasTimeoutDetails(details, history));
  await driver.goTo(`/timeouts/${details.timeoutId}`);
  await waitFor(() => expect(detailsPanel()).toBeInTheDocument());
  return state;
}

async function confirm() {
  await userEvent.click(await screen.findByRole("button", { name: "Yes" }));
}

describe("FEATURE: Timeout details", () => {
  describe("RULE: The page shows the timeout, its payload and its history", () => {
    test("EXAMPLE: Fields and a decoded JSON payload", async ({ driver }) => {
      await openDetails(driver);

      const panel = within(detailsPanel());
      expect(panel.getByText(timeout.timeoutId)).toBeInTheDocument();
      expect(panel.getByText("Sales.Sagas.OrderPolicy, Sales")).toBeInTheDocument();
      expect(panel.getByText("order-48213")).toBeInTheDocument();
      expect(panel.getByText("Sales.control")).toBeInTheDocument();
      await waitFor(() => expect(within(payloadRegion()).getByRole("code")).toHaveTextContent("remorseWindowMinutes"));
    });

    test("EXAMPLE: A payload with an unsupported content type says it cannot be shown", async ({ driver }) => {
      await openDetails(driver, precondition.createTimeoutDetails({ payload: { contentType: "application/x-protobuf", bytes: "AAEC" } }));

      expect(within(payloadRegion()).getByText("The payload cannot be shown.")).toBeInTheDocument();
      expect(within(payloadRegion()).queryByRole("code")).toBeNull();
      expect(screen.queryByRole("checkbox", { name: /Edit the payload/ })).toBeNull();
    });

    test("EXAMPLE: History entries are listed in order", async ({ driver }) => {
      await openDetails(driver, timeout, [
        { eventType: "requested", version: 1, sentUtc: "2026-10-13T09:12:03Z", dueUtc: "2026-10-13T09:42:00Z" },
        { eventType: "changeRejected", version: 2, sentUtc: "2026-10-13T09:15:00Z", operationId: "op-9", reason: "versionMismatch" },
      ]);

      const entries = historyEntries();
      expect(entries).toHaveLength(2);
      expect(entries[0]).toHaveTextContent("Requested");
      expect(entries[1]).toHaveTextContent("Change rejected");
      expect(entries[1]).toHaveTextContent("The timeout changed before the endpoint processed the command.");
    });

    test("EXAMPLE: Every wire event name has a title and an unknown name is labelled unknown", async ({ driver }) => {
      await openDetails(driver, timeout, [
        { eventType: "requested", version: 1, sentUtc: "2026-10-13T09:12:03Z" },
        { eventType: "rescheduled", version: 2, sentUtc: "2026-10-13T09:13:00Z" },
        { eventType: "canceled", version: 3, sentUtc: "2026-10-13T09:14:00Z" },
        { eventType: "triggered", version: 4, sentUtc: "2026-10-13T09:15:00Z" },
        { eventType: "sagaCompleted", version: 5, sentUtc: "2026-10-13T09:16:00Z" },
        { eventType: "endpointStarted", version: 6, sentUtc: "2026-10-13T09:17:00Z" },
        { eventType: "somethingNew", version: 7, sentUtc: "2026-10-13T09:18:00Z" },
      ]);

      const titles = historyEntries().map((entry) => entry.querySelector(".title")?.textContent?.replace(/\s+/g, " ").trim());
      expect(titles).toEqual(["Requested version 1", "Rescheduled version 2", "Canceled version 3", "Triggered version 4", "Saga completed version 5", "Endpoint started version 6", "Unknown event version 7"]);
    });

    test("EXAMPLE: A timeout canceled before its request is seen shows placeholders and can still be forgotten", async ({ driver }) => {
      const finished = precondition.createTimeoutDetails({
        version: 5,
        status: "canceled",
        canManage: false,
        cannotManageReason: "The timeout is not pending",
        timeoutType: undefined,
        dueUtc: undefined,
        requestedUtc: undefined,
        payload: undefined,
        correlationValue: undefined,
      });
      await openDetails(driver, finished);
      await driver.setUp(precondition.hasTimeouts([]));
      const commands = await driver.setUp(precondition.acceptsTimeoutCommands(finished.timeoutId, { status: 204 }));

      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Unknown timeout type");
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Canceled");
      const panel = within(detailsPanel());
      expect(panel.getAllByText("Not reported")).toHaveLength(2);
      expect(dueInput().value).toBe("");
      expect(actionButton("Reschedule")).toBeDisabled();
      expect(restrictions()).toHaveTextContent("The timeout is not pending");

      await userEvent.click(actionButton("Forget"));
      expect(await screen.findByText(/ServiceControl will stop showing this timeout\./)).toBeInTheDocument();
      await confirm();

      await waitFor(() => expect(commands).toEqual([{ action: "forget", body: { expectedVersion: 5 } }]));
    });

    test("EXAMPLE: An unknown timeout is explained", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasNoTimeoutDetails("missing"));

      await driver.goTo("/timeouts/missing");

      await waitFor(() => expect(screen.getByRole("note", { name: "timeout-not-found" })).toBeInTheDocument());
    });
  });

  describe("RULE: Actions send the displayed version and wait for the endpoint", () => {
    test("EXAMPLE: Reschedule sends expectedVersion and the new due time, then shows the confirmed outcome", async ({ driver }) => {
      operationPolling.intervalMs = 20;
      await openDetails(driver);
      const commands = await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId));
      const operation = await driver.setUp(precondition.hasTimeoutOperation("op-1"));

      await userEvent.clear(dueInput());
      await userEvent.type(dueInput(), "2099-02-03T04:05");
      await userEvent.click(actionButton("Reschedule"));

      await waitFor(() => expect(commands).toEqual([{ action: "reschedule", body: { expectedVersion: 3, dueUtc: "2099-02-03T04:05:00.000Z" } }]));
      await waitFor(() => expect(noticeText()).toContain("Waiting for the endpoint"));
      expect(actionButton("Trigger now")).toBeDisabled();
      operation.status = "succeeded";
      await waitFor(() => expect(noticeText()).toContain("Change applied"));
      expect(actionButton("Trigger now")).toBeEnabled();
    });

    test("EXAMPLE: An edited JSON payload is sent as the edited text, keeping integers beyond double precision", async ({ driver }) => {
      const storedText = '{"orderId":9007199254740993,"note":"before"}';
      const editedText = '{"orderId":9007199254740993,"note":"after é"}';
      const precise = precondition.createTimeoutDetails({ version: 3, payload: { contentType: "application/json", bytes: encodeBase64Utf8(storedText) } });
      await openDetails(driver, precise);
      const commands = await driver.setUp(precondition.acceptsTimeoutCommands(precise.timeoutId));
      await driver.setUp(precondition.hasTimeoutOperation("op-1"));

      await userEvent.click(screen.getByRole("checkbox", { name: /Edit the payload/ }));
      const editor = EditorView.findFromDOM(within(await screen.findByLabelText("Edit timeout payload")).getByRole("textbox"))!;
      expect(editor.state.doc.toString()).toBe(storedText);
      const note = storedText.indexOf("before");
      editor.dispatch({ changes: { from: note, to: note + "before".length, insert: "after é" } });
      await userEvent.click(actionButton("Reschedule"));

      await waitFor(() => expect(commands).toHaveLength(1));
      const body = commands[0].body as { expectedVersion: number; payload: { contentType: string; bytes: string } };
      expect(body.expectedVersion).toBe(3);
      expect(body.payload.contentType).toBe("application/json");
      expect(decodeBase64Utf8(body.payload.bytes)).toBe(editedText);
    });

    test("EXAMPLE: Reschedule omits the payload when edit is enabled but the text is unchanged", async ({ driver }) => {
      await openDetails(driver);
      const commands = await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId));
      await driver.setUp(precondition.hasTimeoutOperation("op-1"));

      await userEvent.click(screen.getByRole("checkbox", { name: /Edit the payload/ }));
      expect(await screen.findByLabelText("Edit timeout payload")).toBeInTheDocument();
      await userEvent.click(actionButton("Reschedule"));

      await waitFor(() => expect(commands).toHaveLength(1));
      expect(commands[0].body).toEqual({ expectedVersion: 3, dueUtc: "2099-01-01T09:42:00.000Z" });
    });

    test("EXAMPLE: Trigger now asks for confirmation, then sends expectedVersion", async ({ driver }) => {
      await openDetails(driver);
      const commands = await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId));
      await driver.setUp(precondition.hasTimeoutOperation("op-1"));

      await userEvent.click(actionButton("Trigger now"));
      expect(commands).toHaveLength(0);
      await confirm();

      await waitFor(() => expect(commands).toEqual([{ action: "trigger", body: { expectedVersion: 3 } }]));
    });

    test("EXAMPLE: Cancel sends expectedVersion", async ({ driver }) => {
      await openDetails(driver);
      const commands = await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId));
      await driver.setUp(precondition.hasTimeoutOperation("op-1"));

      await userEvent.click(actionButton("Cancel timeout"));
      await confirm();

      await waitFor(() => expect(commands).toEqual([{ action: "cancel", body: { expectedVersion: 3 } }]));
    });

    test("EXAMPLE: Forget sends expectedVersion and returns to the list", async ({ driver }) => {
      await openDetails(driver);
      await driver.setUp(precondition.hasTimeouts([]));
      const commands = await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId, { status: 204 }));

      await userEvent.click(actionButton("Forget"));
      await confirm();

      await waitFor(() => expect(commands).toEqual([{ action: "forget", body: { expectedVersion: 3 } }]));
      await waitFor(() => expect(screen.getByRole("heading", { name: "Timeouts" })).toBeInTheDocument());
    });

    test("EXAMPLE: A rejected operation shows the reason", async ({ driver }) => {
      operationPolling.intervalMs = 20;
      await openDetails(driver);
      await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId));
      await driver.setUp(precondition.hasTimeoutOperation("op-1", { status: "rejected", reason: "timeoutNotFound" }));

      await userEvent.click(actionButton("Reschedule"));

      await waitFor(() => expect(noticeText()).toContain("The endpoint rejected the change"));
      expect(noticeText()).toContain("probably fired or was canceled first");
    });

    test("EXAMPLE: A timeout with a pending operation disables the actions until the outcome arrives", async ({ driver }) => {
      operationPolling.intervalMs = 20;
      await driver.setUp(precondition.serviceControlWithMonitoring);
      const operation = await driver.setUp(precondition.hasTimeoutOperation("op-7"));
      await driver.setUp(precondition.hasTimeoutDetails({ ...timeout, pendingOperation: precondition.createPendingOperation("op-7") }));

      await driver.goTo(`/timeouts/${timeout.timeoutId}`);

      await waitFor(() => expect(actionButton("Cancel timeout")).toBeDisabled());
      operation.status = "succeeded";
      await waitFor(() => expect(actionButton("Cancel timeout")).toBeEnabled());
    });
  });

  describe("RULE: Conflicts and unsupported endpoints are explained", () => {
    test("EXAMPLE: 409 reloads the page and explains", async ({ driver }) => {
      const state = await openDetails(driver);
      await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId, { status: 409, body: {} }));
      state.details = { ...state.details, version: 4, timeoutType: "ChangedTimeout" };

      await userEvent.click(actionButton("Reschedule"));

      await waitFor(() => expect(noticeText()).toContain("The timeout changed"));
      expect(noticeText()).toContain("version 3");
      await waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("ChangedTimeout"));
      expect(screen.getByText("The page shows version 4.", { exact: false })).toBeInTheDocument();
    });

    test("EXAMPLE: 422 says the endpoint needs an upgrade and disables the action", async ({ driver }) => {
      await openDetails(driver);
      await driver.setUp(precondition.acceptsTimeoutCommands(timeout.timeoutId, { status: 422, body: {} }));

      await userEvent.click(actionButton("Reschedule"));

      await waitFor(() => expect(noticeText()).toContain("Upgrade the endpoint"));
      expect(actionButton("Reschedule")).toBeDisabled();
      expect(actionButton("Cancel timeout")).toBeEnabled();
    });
  });

  describe("RULE: Actions are available only to users who may manage the timeout", () => {
    test("EXAMPLE: canManage=false disables endpoint actions with the reason, but not forget", async ({ driver }) => {
      await openDetails(driver, { ...timeout, canManage: false });

      expect(actionButton("Reschedule")).toBeDisabled();
      expect(actionButton("Trigger now")).toBeDisabled();
      expect(actionButton("Cancel timeout")).toBeDisabled();
      expect(actionButton("Forget")).toBeEnabled();
      expect(restrictions()).toHaveTextContent("ServiceControl reports that this timeout cannot be managed.");
      expect(restrictions()).not.toHaveTextContent("upgrade");
    });

    test("EXAMPLE: cannotManageReason from ServiceControl is shown instead of an upgrade hint", async ({ driver }) => {
      await openDetails(driver, { ...timeout, canManage: false, cannotManageReason: "Another change to this timeout is waiting for the endpoint", pendingOperation: precondition.createPendingOperation("op-1") });

      expect(actionButton("Reschedule")).toBeDisabled();
      expect(actionButton("Forget")).toBeEnabled();
      expect(restrictions()).toHaveTextContent("Another change to this timeout is waiting for the endpoint");
      expect(restrictions()).not.toHaveTextContent("upgrade");
    });

    test("EXAMPLE: A viewer without timeouts:manage sees every action disabled", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes([ApiRoutes.viewTimeouts, ApiRoutes.viewFailedMessages]));
      await driver.setUp(precondition.hasTimeoutDetails(timeout));

      await driver.goTo(`/timeouts/${timeout.timeoutId}`);

      await waitFor(() => expect(detailsPanel()).toBeInTheDocument(), { timeout: 5000 });
      await waitFor(() => expect(restrictions()).toHaveTextContent("timeouts:manage"), { timeout: 5000 });
      for (const name of ["Reschedule", "Trigger now", "Cancel timeout", "Forget"]) {
        expect(actionButton(name)).toBeDisabled();
      }
    });

    test("EXAMPLE: A manager can use the actions", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasAllowedRoutes([ApiRoutes.viewTimeouts, ApiRoutes.rescheduleTimeout, ApiRoutes.triggerTimeout, ApiRoutes.cancelTimeout, ApiRoutes.forgetTimeout]));
      await driver.setUp(precondition.hasTimeoutDetails(timeout));

      await driver.goTo(`/timeouts/${timeout.timeoutId}`);

      await waitFor(() => expect(detailsPanel()).toBeInTheDocument(), { timeout: 5000 });
      await waitFor(() => expect(actionButton("Cancel timeout")).toBeEnabled(), { timeout: 5000 });
      expect(restrictions()).toBeNull();
    });
  });
});

void url;
