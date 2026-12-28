import { inject, type InjectionKey } from "vue";
import { authFetch } from "@/composables/useAuthenticatedFetch";

/** Provided by ExtensionView: the URL of the folder the current extension was loaded from. */
export const extensionFolderKey: InjectionKey<() => string> = Symbol("extensionFolder");

/** The administrator sets the address in config.json, so that the token only goes where they decided. */
async function readBackendUrl(folder: string): Promise<URL | undefined> {
  try {
    // A static file served next to the extension, so no token is needed.
    // eslint-disable-next-line local/no-raw-fetch
    const response = await fetch(new URL("config.json", folder), { cache: "no-cache" });
    if (!response.ok) return undefined;
    const { backendUrl } = await response.json();
    if (typeof backendUrl !== "string" || !backendUrl) return undefined;
    return new URL(backendUrl.endsWith("/") ? backendUrl : `${backendUrl}/`, document.baseURI);
  } catch {
    // No config.json. Some hosts answer a missing file with index.html.
    return undefined;
  }
}

/** Access to the extension's own backend. Call it from a component's setup. */
export function useBackend() {
  const folder = inject(extensionFolderKey);
  if (!folder) throw new Error("useBackend can only be used in an extension page");

  const baseUrl = readBackendUrl(folder());

  return {
    isConfigured: async () => (await baseUrl) !== undefined,
    /** Sends the signed-in user's token. The path is relative to the backend URL. */
    async fetch(path: string, init?: RequestInit): Promise<Response> {
      const base = await baseUrl;
      if (!base) throw new Error("No backend is configured for this extension");

      const url = new URL(path.replace(/^\/+/, ""), base);
      if (!url.href.startsWith(base.href)) throw new Error(`${path} is not part of the extension's backend`);
      return authFetch(url.href, init);
    },
  };
}
