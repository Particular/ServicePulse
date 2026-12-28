import { fileURLToPath } from "node:url";
import { writeFileSync } from "node:fs";
import { defineConfig } from "vite";
import vue from "@vitejs/plugin-vue";
import * as vueRuntime from "vue";
import { hostModules } from "./host-modules.mjs";
import { kitNames } from "./kit-names.mjs";

const publicDir = fileURLToPath(new URL("../public", import.meta.url));

export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  publicDir: false,
  plugins: [
    hostModules({
      vue: { global: "vue", names: Object.keys(vueRuntime) },
      "@servicepulse/kit": {
        global: "kit",
        names: kitNames,
      },
    }),
    vue(),
    {
      name: "write-manifest",
      closeBundle() {
        writeFileSync(`${publicDir}/extensions.json`, JSON.stringify({ extensions: [{ script: "extensions/sample/index.js", style: "extensions/sample/index.css" }] }, null, 2));
      },
    },
  ],
  define: { "process.env.NODE_ENV": JSON.stringify("production") },
  build: {
    outDir: `${publicDir}/extensions/sample`,
    emptyOutDir: true,
    lib: { entry: "src/index.ts", formats: ["es"], fileName: () => "index.js", cssFileName: "index" },
  },
});
