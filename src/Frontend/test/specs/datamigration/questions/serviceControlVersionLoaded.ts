import { waitFor } from "@testing-library/vue";
import { flushPromises } from "@vue/test-utils";
import { expect } from "vitest";
import { useEnvironmentAndVersionsStore } from "@/stores/EnvironmentAndVersionsStore";

export async function serviceControlVersionLoaded(version: string) {
  const environmentStore = useEnvironmentAndVersionsStore();
  await waitFor(() => expect(environmentStore.environment.sc_version).toBe(version));
  await flushPromises();
}
