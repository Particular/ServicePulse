/**
 * Scenario: Extensions
 *
 * ServiceControl with enough endpoints for the sample extension to page its table.
 *
 * Usage:
 *   npm run build:sample-extension
 *   VITE_MOCK_SCENARIO=extensions npm run dev:mocks
 */
import { createScenario } from "./scenario-helper";
import * as precondition from "../../preconditions";

const { worker, runScenario } = createScenario();

export { worker };
export const setupComplete = runScenario(async ({ driver }) => {
  await driver.setUp(precondition.serviceControlWithMonitoring);
  await driver.setUp(precondition.HasHealthyAndUnHealthyNamedEndpoints(20, 4, "Sales.Endpoint"));
});
