import { afterAll, afterEach, beforeAll, beforeEach, vi } from "vitest";
import { config } from "@vue/test-utils";
import { cleanup } from "@testing-library/vue";
import { mockServer } from "../../mock-server";
import "@testing-library/jest-dom/vitest";
import monitoringClient from "@/components/monitoring/monitoringClient";
import serviceControlClient from "@/components/serviceControlClient";
import VueTippy from "vue-tippy";
import { settleRequestsAfterTest, trackRequestsInFlight } from "./requestsInFlight";

function getBoundingClientRect(): DOMRect {
  const rect = {
    x: 0,
    y: 0,
    bottom: 0,
    height: 0,
    left: 0,
    right: 0,
    top: 0,
    width: 0,
  };

  return { ...rect, toJSON: () => rect };
}

class FakeDOMRectList extends Array<DOMRect> implements DOMRectList {
  item(index: number): DOMRect | null {
    return this[index];
  }
}

// Removes test warning noise failing to resolve tippy
if (!config.global.plugins.includes(VueTippy)) {
  config.global.plugins.push(VueTippy);
}

const defaultConfig = {
  default_route: "/dashboard",
  version: "2.8.0",
  service_control_url: "http://localhost:33333/api/",
  monitoring_urls: ["http://localhost:33633/"],
  showPendingRetry: false,
};

export function disableMonitoring() {
  vi.stubGlobal("defaultConfig", { ...defaultConfig, ...{ monitoring_urls: ["!"] } });
  monitoringClient.resetUrl();
  serviceControlClient.resetUrl();
}

trackRequestsInFlight();

// jsdom navigates when an <a> without href is clicked; browsers don't: https://html.spec.whatwg.org/multipage/links.html#links-created-by-a-and-area-elements
window.addEventListener(
  "click",
  (event) => {
    const anchor = event.target instanceof Element ? event.target.closest("a") : null;
    if (anchor && !anchor.hasAttribute("href")) {
      event.preventDefault();
    }
  },
  { capture: true }
);

beforeEach(() => {
  vi.stubGlobal("defaultConfig", defaultConfig);
  monitoringClient.resetUrl();
  serviceControlClient.resetUrl();
});

beforeAll(() => {
  document.elementFromPoint = (): null => null;
  Element.prototype.scrollIntoView = (): void => {};
  window.matchMedia = (query: string) => ({ matches: false, media: query, onchange: null, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {}, dispatchEvent: () => false }) as MediaQueryList;
  HTMLElement.prototype.getBoundingClientRect = getBoundingClientRect;
  HTMLElement.prototype.getClientRects = (): DOMRectList => new FakeDOMRectList();
  Range.prototype.getBoundingClientRect = getBoundingClientRect;
  Range.prototype.getClientRects = (): DOMRectList => new FakeDOMRectList();

  mockServer.listen({
    onUnhandledFrame: ({ defaults }) => {
      defaults.warn();
    },
  });
});

// Vitest runs a spec's afterEach before this one, so handlers are reset here, after unmount and settle, or a teardown request escapes to the network
afterEach(async () => {
  cleanup();
  await settleRequestsAfterTest();
  mockServer.resetHandlers();
});

afterAll(() => {
  mockServer.close();
});
