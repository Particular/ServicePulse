import { createApp } from "vue";
import type { Router } from "vue-router";
import logger from "@/logger";
import AuthApp from "./AuthApp.vue";
import VueTippy from "vue-tippy";
import { createPinia } from "pinia";
import SimpleTypeahead from "vue3-simple-typeahead";

const tippyOptions = {
  // A modal dialog renders in the browser's top layer, above anything appended to body.
  defaultProps: { appendTo: (reference: Element) => reference.closest("dialog") ?? document.body },
};

export function mount({ router }: { router: Router }) {
  router.beforeEach((to) => {
    document.title = to.meta.title || "ServicePulse";
  });

  const app = createApp(AuthApp);
  app.use(router).use(SimpleTypeahead).use(createPinia()).use(VueTippy, tippyOptions);
  app.mount(`#app`);

  app.config.errorHandler = (err, instance) => {
    logger.error(instance, err);
  };

  return app;
}
