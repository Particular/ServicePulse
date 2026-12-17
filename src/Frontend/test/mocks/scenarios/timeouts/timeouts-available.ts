/**
 * Scenario: Timeouts Available
 *
 * ServiceControl reports the saga-timeouts protocol and has pending, overdue and failed timeouts.
 * One timeout (endpoint Legacy) has canManage=false and a payload ServicePulse cannot render.
 * One timeout was canceled before ServiceControl saw the request, so it omits the timeout type and dates. It appears on the All tab.
 *
 * Usage:
 *   VITE_MOCK_SCENARIO=timeouts-available npm run dev:mocks
 *
 * Test:
 *   1. The side bar shows Timeouts with an overdue count of 1
 *   2. Open Timeouts, switch tabs, filter, and group
 *   3. Open a timeout and use Reschedule, Trigger now, Cancel, or Forget
 */
import { createScenario } from "../scenario-helper";
import * as precondition from "../../../preconditions";

const { worker, runScenario } = createScenario();

export { worker };
export const setupComplete = runScenario(precondition.scenarioTimeouts);
