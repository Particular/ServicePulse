import { defineConfig } from "vite";
import { servicePulseExtension } from "servicepulse-extension-sdk/vite";

export default defineConfig({
  plugins: [servicePulseExtension({ id: "sample" })],
});
