import vue from "@vitejs/plugin-vue";

// ServicePulse provides these through its import map, so an extension does not bundle them.
const shared = ["vue", "vue-router", "servicepulse-extension-sdk/kit"];

/** Builds dist/<id>/, the folder to copy into the ServicePulse extensions folder. */
export function servicePulseExtension({ id, entry = "src/index.ts" }) {
  if (!/^[a-z0-9-]+$/.test(id ?? "")) throw new Error("The extension id may contain only a-z, 0-9 and -");

  return [
    vue(),
    {
      name: "servicepulse-extension",
      config: () => ({
        publicDir: false,
        define: { "process.env.NODE_ENV": JSON.stringify("production") },
        build: {
          outDir: `dist/${id}`,
          lib: { entry, formats: ["es"], fileName: () => "index.js", cssFileName: "index" },
          rolldownOptions: { external: shared },
        },
      }),
    },
  ];
}
