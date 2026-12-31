import makeRouter from "./router";
import { loadExtensions } from "./extensions/loader";
import { mount } from "./mount";
import "vue3-simple-typeahead/dist/vue3-simple-typeahead.css"; //Optional default CSS
import "./assets/main.css";
import "tippy.js/dist/tippy.css";

async function conditionallyEnableMocking() {
  if (process.env.NODE_ENV !== "dev-mocks") {
    return;
  }

  const { loadScenario } = await import("@/../test/mocks/scenarios");
  const { worker } = await loadScenario();

  // `worker.start()` returns a Promise that resolves
  // once the Service Worker is up and ready to intercept requests.
  return worker.start();
}

conditionallyEnableMocking().then(async () => {
  const router = makeRouter();
  // Before mount, so that a bookmarked extension page resolves on the first navigation.
  await loadExtensions(router);
  mount({ router });
});
