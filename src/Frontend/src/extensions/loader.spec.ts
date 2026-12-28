import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createMemoryHistory, createRouter } from "vue-router";
import { kitNames } from "../../sample-extension/kit-names.mjs";
import * as kit from "./kit";
import { loadExtensions } from "./loader";
import { extensions } from "./registry";

const extension = (id: string, apiVersion = 1) => ({ default: { apiVersion, id, title: id, icon: {}, component: {} } });
const makeRouter = () => createRouter({ history: createMemoryHistory(), routes: [] });
const serveManifest = (...scripts: string[]) => vi.stubGlobal("fetch", () => Promise.resolve(Response.json({ extensions: scripts.map((script) => ({ script })) })));

describe("loadExtensions", () => {
  beforeEach(() => extensions.splice(0));
  afterEach(() => vi.unstubAllGlobals());

  test("registers a route for each extension in manifest order", async () => {
    serveManifest("a.js", "b.js");
    const router = makeRouter();

    await loadExtensions(router, (url) => Promise.resolve(extension(url.endsWith("a.js") ? "a" : "b")));

    expect(extensions.map(({ id }) => id)).toEqual(["a", "b"]);
    expect(router.resolve("/ext/a/detail").name).toBe("extension-a");
  });

  test("skips extensions that fail, target another API version or come from another origin", async () => {
    serveManifest("broken.js", "old.js", "https://example.com/remote.js", "good.js");
    const load = vi.fn((url: string) => (url.endsWith("broken.js") ? Promise.reject(new Error("syntax")) : Promise.resolve(url.endsWith("old.js") ? extension("old", 0) : extension("good"))));

    await loadExtensions(makeRouter(), load);

    expect(extensions.map(({ id }) => id)).toEqual(["good"]);
    expect(load).not.toHaveBeenCalledWith("https://example.com/remote.js");
  });

  test("loads nothing when the host answers a missing manifest with a page", async () => {
    vi.stubGlobal("fetch", () => Promise.resolve(new Response("<!doctype html>")));

    await loadExtensions(makeRouter(), vi.fn());

    expect(extensions).toHaveLength(0);
  });

  test("the sample build knows every kit export", () => {
    expect([...kitNames].sort()).toEqual(Object.keys(kit).sort());
  });
});
