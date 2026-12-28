import * as vue from "vue";
import type { Router } from "vue-router";
import logger from "@/logger";
import ExtensionView from "./ExtensionView.vue";
import * as kit from "./kit";
import { extensionPath, extensions } from "./registry";
import { EXTENSION_API_VERSION, type Extension } from "./types";

export interface ManifestEntry {
  script: string;
  style?: string;
}

export type ImportModule = (url: string) => Promise<{ default?: unknown }>;

const LOAD_TIMEOUT_MS = 5000;

const importModule: ImportModule = (url) => import(/* @vite-ignore */ url);

export async function loadExtensions(router: Router, load: ImportModule = importModule) {
  const entries = await readManifest();
  if (entries.length === 0) return;

  Object.assign(window, { ServicePulse: { vue, kit } });

  const results = await Promise.allSettled(entries.map((entry) => loadExtension(entry, load)));
  // Registered in manifest order, so the menu order does not depend on which script arrives first.
  results.forEach((result, index) => {
    if (result.status === "rejected") {
      logger.error(`Extension ${entries[index]?.script} was not loaded`, result.reason);
      return;
    }
    register(router, result.value.extension, result.value.folder);
  });
}

async function readManifest(): Promise<ManifestEntry[]> {
  try {
    // A static file next to index.html, so no token is needed.
    // eslint-disable-next-line local/no-raw-fetch
    const response = await fetch("extensions.json", { cache: "no-cache", signal: AbortSignal.timeout(LOAD_TIMEOUT_MS) });
    if (!response.ok) return [];
    const manifest = await response.json();
    return Array.isArray(manifest?.extensions) ? manifest.extensions : [];
  } catch {
    // No manifest. Some hosts answer a missing file with index.html.
    return [];
  }
}

function sameOriginUrl(path: string) {
  const url = new URL(path, document.baseURI);
  if (url.origin !== window.location.origin) throw new Error(`${path} is not served by ServicePulse`);
  return url.href;
}

async function loadExtension(entry: ManifestEntry, load: ImportModule): Promise<{ extension: Extension; folder: string }> {
  const script = sameOriginUrl(entry.script);
  const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("Timed out")), LOAD_TIMEOUT_MS));
  const { default: extension } = await Promise.race([load(script), timeout]);

  if (!isExtension(extension)) throw new Error("The default export is not an extension");
  if (extension.apiVersion !== EXTENSION_API_VERSION) throw new Error(`Built for extension API ${extension.apiVersion}, ServicePulse provides ${EXTENSION_API_VERSION}`);

  if (entry.style) {
    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = sameOriginUrl(entry.style);
    document.head.appendChild(link);
  }

  return { extension, folder: new URL(".", script).href };
}

function isExtension(value: unknown): value is Extension {
  const candidate = value as Partial<Extension> | undefined;
  return !!candidate && /^[a-z0-9-]+$/.test(candidate.id ?? "") && !!candidate.title && !!candidate.icon && !!candidate.component;
}

function register(router: Router, extension: Extension, folder: string) {
  if (extensions.some(({ id }) => id === extension.id)) {
    logger.error(`Extension id ${extension.id} is used twice`);
    return;
  }
  router.addRoute({
    path: `${extensionPath(extension.id)}/:subPath(.*)*`,
    name: `extension-${extension.id}`,
    component: ExtensionView,
    props: { extension, folder },
    meta: { title: `${extension.title} • ServicePulse` },
  });
  extensions.push(extension);
}
