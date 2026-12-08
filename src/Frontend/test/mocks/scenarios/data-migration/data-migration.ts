import * as precondition from "../../../preconditions";
import { createScenario } from "../scenario-helper";
import { installDataMigrationDevControls, respondToDataMigrationAction, respondToDataMigrationCopiesFrom, respondToDataMigrationStatus } from "../../data-migration-state";

const { worker, driver, runScenario } = createScenario();

export { worker };

installDataMigrationDevControls();

export const setupComplete = (async () => {
  await runScenario(precondition.serviceControlWithDataMigration);
  await runScenario(() => {
    const migrationUrl = `${window.defaultConfig.service_control_url}migration`;

    driver.mockEndpointDynamic(migrationUrl, "get", () => Promise.resolve(respondToDataMigrationStatus()));
    for (const action of ["start", "pause", "resume", "retry", "abandon"] as const) {
      driver.mockEndpointDynamic(`${migrationUrl}/categories/:categoryId/${action}`, "post", async (_url, params, request) => {
        const body = (await request.json().catch(() => null)) as { copies_from?: string | null } | null;
        return respondToDataMigrationAction(action, String(params.categoryId), body?.copies_from ?? null);
      });
    }
    driver.mockEndpointDynamic(`${migrationUrl}/cancel`, "post", () => Promise.resolve(respondToDataMigrationAction("cancel", null)));
    driver.mockEndpointDynamic(`${migrationUrl}/acknowledge`, "post", () => Promise.resolve(respondToDataMigrationAction("acknowledge", null)));
    driver.mockEndpointDynamic(`${migrationUrl}/categories/:categoryId/copies-from`, "put", async (_url, params, request) => {
      const body = (await request.json().catch(() => null)) as { copies_from?: string | null } | null;
      if (!body || typeof body !== "object" || !("copies_from" in body)) {
        return { status: 400, body: { title: "One or more validation errors occurred.", status: 400 } };
      }
      return respondToDataMigrationCopiesFrom(String(params.categoryId), body.copies_from ?? null);
    });
    return Promise.resolve();
  });
})();
