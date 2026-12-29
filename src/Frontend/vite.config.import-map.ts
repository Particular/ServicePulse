// Vite plugin for ServicePulse's own build. It publishes the modules that extensions share with ServicePulse.
import type { Plugin } from "vite";

const specifiers = { "shared-vue": "vue", "shared-vue-router": "vue-router", "shared-kit": "servicepulse-extension-sdk/kit" };
const sources = { "shared-vue": "src/extensions/shared/vue.ts", "shared-vue-router": "src/extensions/shared/vue-router.ts", "shared-kit": "src/extensions/shared/kit.ts" };

export function sharedModuleImportMap(): Plugin {
  return {
    name: "servicepulse-import-map",
    config: (_, { command }) => (command === "build" ? { build: { rolldownOptions: { input: { index: "index.html", ...sources }, preserveEntrySignatures: "strict" } } } : {}),
    transformIndexHtml: {
      order: "post",
      handler(html, { bundle }) {
        const imports = Object.fromEntries(
          Object.entries(specifiers).map(([name, specifier]) => {
            // The dev server serves the sources; a build has hashed file names.
            const file = bundle ? Object.values(bundle).find((output) => output.type === "chunk" && output.name === name)?.fileName : sources[name as keyof typeof sources];
            if (!file) throw new Error(`No chunk was built for ${specifier}`);
            return [specifier, `./${file}`];
          })
        );
        // The map must come before the first module script.
        return html.replace("</title>", `</title>\n    <script type="importmap">${JSON.stringify({ imports })}</script>`);
      },
    },
  };
}
