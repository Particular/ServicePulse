import type { SetupFactoryOptions } from "../driver";
import type { RouteRef } from "@/composables/apiRoutes";
import { serviceControlMainInstance } from "../mocks/service-control-instance-template";
import { serviceControlVersionSupportingAllMessages } from "./platformCapabilities";

const serviceControlUrl = () => window.defaultConfig.service_control_url;

export const hasTimeoutProtocol =
  (protocols = [{ name: "saga-timeouts", versions: ["1.0"] }]) =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpoint(`${serviceControlUrl()}timeouts/protocol`, { body: { protocols } });
  };

export const hasNoTimeoutProtocol = ({ driver }: SetupFactoryOptions) => {
  driver.mockEndpoint(`${serviceControlUrl()}timeouts/protocol`, { status: 404, body: { title: "Not Found" } });
};

// Overdue badge: answers every list request with an empty page and the requested overdue total.
export const hasOverdueTimeoutCount =
  (overdue: number) =>
  ({ driver }: SetupFactoryOptions) => {
    driver.mockEndpointDynamic(`${serviceControlUrl()}timeouts`, "get", (url) => {
      const status = url.searchParams.get("status");
      return Promise.resolve({ body: [], headers: { "Total-Count": String(status === "overdue" ? overdue : 0) } });
    });
  };

// Makes the primary instance advertise my_routes_url and serves the allowed-route manifest, so route gating is on.
export const hasAllowedRoutes =
  (routes: RouteRef[]) =>
  ({ driver }: SetupFactoryOptions) => {
    const url = serviceControlUrl();
    driver.mockEndpoint(url, { body: { ...serviceControlMainInstance, my_routes_url: `${url}my/routes` }, headers: { "X-Particular-Version": serviceControlVersionSupportingAllMessages } });
    driver.mockEndpoint(`${url}my/routes`, { body: { roles: [], routes: routes.map((r) => ({ method: r.method, url_template: r.path })) } });
  };
