import { flushPromises } from "@vue/test-utils";
import { mockServer } from "../../../mock-server";

export function migrationStatusAnswered() {
  const migrationUrl = `${window.defaultConfig.service_control_url}migration`;
  return new Promise<void>((resolve) => {
    const listener = ({ request }: { request: Request }) => {
      if (request.method === "GET" && request.url === migrationUrl) {
        mockServer.events.removeListener("response:mocked", listener);
        setTimeout(() => flushPromises().then(() => resolve()), 50);
      }
    };
    mockServer.events.on("response:mocked", listener);
  });
}
