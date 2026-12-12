import { beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { HttpError } from "@/utils/HttpError";

const { fetchTypedFromServiceControl } = vi.hoisted(() => ({ fetchTypedFromServiceControl: vi.fn() }));
vi.mock("@/components/serviceControlClient", () => ({ default: { fetchTypedFromServiceControl } }));

import { normalizeGroups, timeoutsPerPage, useTimeoutsStore } from "@/stores/TimeoutsStore";

const response = (total: number) => ({ headers: { get: (name: string) => (name === "Total-Count" ? String(total) : null) } }) as unknown as Response;
const supported = [{}, { protocols: [{ name: "saga-timeouts", versions: ["1.0"] }] }];

describe("TimeoutsStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchTypedFromServiceControl.mockReset();
  });

  test("protocol is supported when saga-timeouts 1.x is reported", async () => {
    fetchTypedFromServiceControl.mockResolvedValue(supported);
    const store = useTimeoutsStore();

    await store.ensureProtocol();

    expect(store.protocolSupported).toBe(true);
    expect(fetchTypedFromServiceControl).toHaveBeenCalledWith("timeouts/protocol");
  });

  test.each([
    ["another protocol", [{ name: "other", versions: ["1.0"] }]],
    ["an unsupported major version", [{ name: "saga-timeouts", versions: ["2.0"] }]],
    ["no protocols", []],
  ])("protocol is not supported for %s", async (_, protocols) => {
    fetchTypedFromServiceControl.mockResolvedValue([{}, { protocols }]);
    const store = useTimeoutsStore();

    await store.ensureProtocol();

    expect(store.protocolSupported).toBe(false);
  });

  test("protocol is not supported on 404, and the answer is cached", async () => {
    fetchTypedFromServiceControl.mockRejectedValue(new HttpError(404));
    const store = useTimeoutsStore();

    await store.ensureProtocol();
    await store.ensureProtocol();

    expect(store.protocolSupported).toBe(false);
    expect(fetchTypedFromServiceControl).toHaveBeenCalledTimes(1);
  });

  test("a server error leaves the protocol unknown and retryable", async () => {
    fetchTypedFromServiceControl.mockRejectedValueOnce(new HttpError(503)).mockResolvedValue(supported);
    const store = useTimeoutsStore();

    await store.ensureProtocol();
    expect(store.protocolSupported).toBeUndefined();

    await store.ensureProtocol();
    expect(store.protocolSupported).toBe(true);
  });

  test("the overdue count comes from the Total-Count header and ignores overview filters", async () => {
    fetchTypedFromServiceControl.mockImplementation((suffix: string) => Promise.resolve(suffix === "timeouts/protocol" ? supported : [response(7), []]));
    const store = useTimeoutsStore();
    store.filters.endpoint = "Sales";

    await store.refreshOverdueCount();

    expect(store.overdueCount).toBe(7);
    expect(fetchTypedFromServiceControl).toHaveBeenCalledWith("timeouts?status=overdue&page=1&perPage=1");
  });

  test("the overdue count is not requested when the protocol is unsupported", async () => {
    fetchTypedFromServiceControl.mockRejectedValue(new HttpError(404));
    const store = useTimeoutsStore();

    await store.refreshOverdueCount();

    expect(fetchTypedFromServiceControl).toHaveBeenCalledTimes(1);
  });

  test("the list request carries status, filters and paging", async () => {
    fetchTypedFromServiceControl.mockResolvedValue([response(45), [{ timeoutId: "a" }]]);
    const store = useTimeoutsStore();
    store.status = "failed";
    store.filters = { endpoint: "Sales", sagaType: "Sales.Saga, Sales", timeoutType: "Remorse" };
    store.pageNumber = 2;

    await store.refreshList();

    const params = new URLSearchParams((fetchTypedFromServiceControl.mock.calls[0][0] as string).split("?")[1]);
    expect(Object.fromEntries(params)).toEqual({ status: "failed", page: "2", perPage: String(timeoutsPerPage), endpoint: "Sales", sagaType: "Sales.Saga, Sales", timeoutType: "Remorse" });
    expect(store.totalCount).toBe(45);
    expect(store.items).toHaveLength(1);
  });

  test("changing the status or a filter returns to the first page", async () => {
    fetchTypedFromServiceControl.mockResolvedValue([response(0), []]);
    const store = useTimeoutsStore();
    store.pageNumber = 3;

    await store.setStatus("overdue");
    expect(store.pageNumber).toBe(1);

    store.pageNumber = 3;
    await store.setFilters({ endpoint: "Billing" });
    expect(store.pageNumber).toBe(1);
  });

  test("a failed list request is reported and a later answer clears it", async () => {
    fetchTypedFromServiceControl.mockRejectedValueOnce(new HttpError(500)).mockResolvedValue([response(0), []]);
    const store = useTimeoutsStore();

    await store.refreshList();
    expect(store.failedToLoad).toBe(true);

    await store.refreshList();
    expect(store.failedToLoad).toBe(false);
  });

  test("an older, slower list response does not replace a newer one", async () => {
    let resolveSlow: (value: unknown) => void = () => {};
    fetchTypedFromServiceControl.mockReturnValueOnce(new Promise((resolve) => (resolveSlow = resolve))).mockResolvedValue([response(1), [{ timeoutId: "new" }]]);
    const store = useTimeoutsStore();

    const slow = store.refreshList();
    await store.refreshList();
    resolveSlow([response(9), [{ timeoutId: "old" }]]);
    await slow;

    expect(store.items.map((i) => i.timeoutId)).toEqual(["new"]);
  });

  test("normalizes group counts", () => {
    expect(normalizeGroups([{ name: "b", count: 2 }, { name: "a", count: 1 }, { count: 5 }])).toEqual([
      { name: "a", count: 1 },
      { name: "b", count: 2 },
    ]);
    expect(normalizeGroups(undefined)).toEqual([]);
  });
});
