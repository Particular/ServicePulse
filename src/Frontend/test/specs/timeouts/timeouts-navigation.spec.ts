import { vi, expect } from "vitest";
import { createOidcMock } from "../../mocks/oidc-client-mock";

vi.mock("oidc-client-ts", () => createOidcMock());

import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { configure, waitFor, screen } from "@testing-library/vue";
import { ApiRoutes } from "@/composables/apiRoutes";
import { timeoutsMenuItem } from "./questions/timeoutsMenu";

// The mocked requests settle quickly, but CI machines can be slow.
configure({ asyncUtilTimeout: 5000 });

describe("FEATURE: Timeouts navigation", () => {
  describe("RULE: The Timeouts area appears only when ServiceControl reports the saga-timeouts protocol", () => {
    test("EXAMPLE: The menu item shows the overdue count", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeoutProtocol());
      await driver.setUp(precondition.hasOverdueTimeoutCount(7));

      await driver.goTo("/dashboard");

      await waitFor(
        () => {
          expect(timeoutsMenuItem()).toBeInTheDocument();
          expect(timeoutsMenuItem()).toHaveTextContent("7");
        },
        { timeout: 5000 }
      );
    });

    test("EXAMPLE: The menu item is hidden when the protocol endpoint does not exist", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasNoTimeoutProtocol);

      await driver.goTo("/dashboard");

      await waitFor(() => expect(screen.getByRole("link", { name: /Custom Checks/ })).toBeInTheDocument());
      expect(timeoutsMenuItem()).not.toBeInTheDocument();
    });

    test("EXAMPLE: The menu item is hidden when the protocol list has no saga-timeouts entry", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeoutProtocol([{ name: "other", versions: ["1.0"] }]));

      await driver.goTo("/dashboard");

      await waitFor(() => expect(screen.getByRole("link", { name: /Custom Checks/ })).toBeInTheDocument());
      expect(timeoutsMenuItem()).not.toBeInTheDocument();
    });

    test("EXAMPLE: The menu item is hidden for a protocol with an unsupported major version", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasTimeoutProtocol([{ name: "saga-timeouts", versions: ["2.0"] }]));

      await driver.goTo("/dashboard");

      await waitFor(() => expect(screen.getByRole("link", { name: /Custom Checks/ })).toBeInTheDocument());
      expect(timeoutsMenuItem()).not.toBeInTheDocument();
    });
  });

  describe("RULE: The Timeouts area appears only when the user may call the timeouts routes", () => {
    test("EXAMPLE: A user with the timeouts view permission sees the menu item", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasTimeoutProtocol());
      await driver.setUp(precondition.hasOverdueTimeoutCount(0));
      await driver.setUp(precondition.hasAllowedRoutes([ApiRoutes.viewFailedMessages, ApiRoutes.viewTimeouts]));

      await driver.goTo("/dashboard");

      await waitFor(() => expect(timeoutsMenuItem()).toBeInTheDocument(), { timeout: 5000 });
    });

    test("EXAMPLE: A user without the timeouts view permission does not see the menu item", async ({ driver }) => {
      await driver.setUp(precondition.serviceControlWithMonitoring);
      await driver.setUp(precondition.hasAuthenticationEnabled());
      await driver.setUp(precondition.hasTimeoutProtocol());
      await driver.setUp(precondition.hasOverdueTimeoutCount(0));
      await driver.setUp(precondition.hasAllowedRoutes([ApiRoutes.viewFailedMessages]));

      await driver.goTo("/dashboard");

      await waitFor(() => expect(screen.getByRole("link", { name: /Failed Messages/ })).toBeInTheDocument());
      expect(timeoutsMenuItem()).not.toBeInTheDocument();
    });
  });
});
