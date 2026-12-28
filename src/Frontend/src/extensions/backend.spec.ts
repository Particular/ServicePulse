import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createApp } from "vue";
import { extensionFolderKey, useBackend } from "./backend";

const authFetch = vi.hoisted(() => vi.fn(() => Promise.resolve(new Response())));
vi.mock("@/composables/useAuthenticatedFetch", () => ({ authFetch }));

function backendWithConfig(config: string) {
  vi.stubGlobal(
    "fetch",
    vi.fn(() => Promise.resolve(new Response(config)))
  );
  const app = createApp({});
  app.provide(extensionFolderKey, () => "http://pulse.test/extensions/sample/");
  return app.runWithContext(() => useBackend());
}

describe("FEATURE: Extension backends", () => {
  beforeEach(() => authFetch.mockClear());
  afterEach(() => vi.unstubAllGlobals());

  test("EXAMPLE: A request goes to the configured backend with the user's token", async () => {
    const backend = backendWithConfig(`{ "backendUrl": "https://reports.test/api" }`);

    await backend.fetch("/notes", { method: "POST" });

    expect(authFetch).toHaveBeenCalledWith("https://reports.test/api/notes", { method: "POST" });
  });

  test.each(["https://elsewhere.test/notes", "//elsewhere.test/notes", "../admin"])("EXAMPLE: The token is not sent outside the backend (%s)", async (path) => {
    const backend = backendWithConfig(`{ "backendUrl": "https://reports.test/api/" }`);

    const request = backend.fetch(path);

    if (path.startsWith("//")) {
      // Leading slashes are dropped, so this stays a path under the backend.
      await request;
      expect(authFetch).toHaveBeenCalledWith("https://reports.test/api/elsewhere.test/notes", undefined);
    } else {
      await expect(request).rejects.toThrow("not part of");
      expect(authFetch).not.toHaveBeenCalled();
    }
  });

  test("EXAMPLE: An extension without config.json has no backend", async () => {
    const backend = backendWithConfig("<!doctype html>");

    expect(await backend.isConfigured()).toBe(false);
  });
});
