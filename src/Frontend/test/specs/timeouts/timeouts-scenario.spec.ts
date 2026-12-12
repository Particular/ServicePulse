import { configure, screen, waitFor, within } from "@testing-library/vue";
import { expect } from "vitest";
import { test, describe } from "../../drivers/vitest/driver";
import * as precondition from "../../preconditions";
import { timeoutRows } from "./questions/timeoutsOverview";
import { payloadRegion } from "./questions/timeoutDetails";

configure({ asyncUtilTimeout: 5000 });

describe("FEATURE: The timeouts mock scenario", () => {
  test("EXAMPLE: The scenario serves the overview and the details of a timeout it lists", async ({ driver }) => {
    const timeouts = await driver.setUp(precondition.scenarioTimeouts);

    await driver.goTo("/timeouts?status=all");
    await waitFor(() => expect(timeoutRows()).toHaveLength(timeouts.length));

    const legacy = timeouts.find((t) => t.endpointName === "Legacy")!;
    await driver.goTo(`/timeouts/${legacy.timeoutId}`);
    await waitFor(() => expect(within(payloadRegion()).getByText("The payload cannot be shown.")).toBeInTheDocument());
    expect(screen.getByRole("button", { name: "Reschedule" })).toBeDisabled();
  });
});
