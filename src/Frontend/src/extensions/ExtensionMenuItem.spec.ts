import { afterEach, describe, expect, test, vi } from "vitest";
import { createApp, h, nextTick } from "vue";
import { createMemoryHistory, createRouter, RouterView } from "vue-router";
import ExtensionMenuItem from "./ExtensionMenuItem.vue";
import { loadExtensions } from "./loader";
import { extensions } from "./registry";

describe("FEATURE: Extension menu item", () => {
  afterEach(() => vi.unstubAllGlobals());

  test.each([
    ["/ext/sample", true],
    ["/ext/sample/detail/1", true],
    ["/ext/other", false],
  ])("EXAMPLE: The item shows whether %s belongs to its extension", async (path, active) => {
    extensions.splice(0);
    vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ extensions: [{ script: "sample.js" }, { script: "other.js" }] })));
    const router = createRouter({ history: createMemoryHistory(), routes: [{ path: "/", component: RouterView }] });
    await loadExtensions(router, (url) => {
      const id = url.endsWith("sample.js") ? "sample" : "other";
      return Promise.resolve({ default: { apiVersion: 1, id, title: id, icon: { icon: [1, 1, [], "", ""] }, component: {} } });
    });
    await router.push(path);
    const element = document.createElement("div");
    const app = createApp({ render: () => h(ExtensionMenuItem, { extension: extensions[0]! }) }).use(router);

    app.mount(element);
    await nextTick();

    expect(element.querySelector("a")!.classList.contains("router-link-active")).toBe(active);
    app.unmount();
  });
});
