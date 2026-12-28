import { readFileSync } from "node:fs";
import vue from "@vitejs/plugin-vue";
import * as vueRuntime from "vue";
import { hostModules } from "./host-modules.mjs";

/** Builds dist/<id>/, the folder to copy into the ServicePulse extensions folder. */
export function servicePulseExtension({ id, entry = "src/index.ts" }) {
  if (!/^[a-z0-9-]+$/.test(id ?? "")) throw new Error("The extension id may contain only a-z, 0-9 and -");

  const kitNames = JSON.parse(readFileSync(new URL("./dist/kit-names.json", import.meta.url), "utf8"));

  return [
    hostModules({
      vue: { global: "vue", names: Object.keys(vueRuntime) },
      "servicepulse-extension-sdk/kit": { global: "kit", names: kitNames },
    }),
    vue(),
    {
      name: "servicepulse-extension",
      config: () => ({
        publicDir: false,
        define: { "process.env.NODE_ENV": JSON.stringify("production") },
        build: {
          outDir: `dist/${id}`,
          lib: { entry, formats: ["es"], fileName: () => "index.js", cssFileName: "index" },
        },
      }),
    },
  ];
}
