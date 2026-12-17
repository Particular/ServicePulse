import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { HttpError } from "@/utils/HttpError";
import type { TimeoutDetails } from "@/resources/Timeout";

const { fetchTypedFromServiceControl, postToServiceControl } = vi.hoisted(() => ({ fetchTypedFromServiceControl: vi.fn(), postToServiceControl: vi.fn() }));
vi.mock("@/components/serviceControlClient", () => ({ default: { fetchTypedFromServiceControl, postToServiceControl } }));

import { describeRejection, operationPolling, useTimeoutDetailsStore } from "@/stores/TimeoutDetailsStore";

const details = (overrides: Partial<TimeoutDetails> = {}): TimeoutDetails => ({
  timeoutId: "t1",
  version: 3,
  status: "pending",
  endpointName: "Sales",
  sagaType: "Sales.Saga, Sales",
  sagaId: "s1",
  timeoutType: "T",
  dueUtc: "2099-01-01T00:00:00Z",
  requestedUtc: "2026-01-01T00:00:00Z",
  lastChangedUtc: "2026-01-01T00:00:00Z",
  canManage: true,
  ...overrides,
});

const post = (status: number, body: unknown = {}) => ({ status, ok: status >= 200 && status < 300, statusText: "", json: () => Promise.resolve(body) }) as unknown as Response;

function serve(current: { details: TimeoutDetails | HttpError; operations?: { status: string; reason?: string }[] }) {
  fetchTypedFromServiceControl.mockImplementation((suffix: string) => {
    if (suffix.startsWith("timeouts/operations/")) {
      const next = current.operations!.length > 1 ? current.operations!.shift() : current.operations![0];
      return Promise.resolve([{}, next]);
    }
    if (suffix.endsWith("/history")) return Promise.resolve([{}, []]);
    return current.details instanceof HttpError ? Promise.reject(current.details) : Promise.resolve([{}, current.details]);
  });
}

describe("TimeoutDetailsStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    fetchTypedFromServiceControl.mockReset();
    postToServiceControl.mockReset();
    operationPolling.intervalMs = 10;
  });
  afterEach(() => vi.useRealTimers());

  test("loads details and history", async () => {
    serve({ details: details() });
    const store = useTimeoutDetailsStore();

    await store.load("t1");

    expect(store.details?.version).toBe(3);
    expect(fetchTypedFromServiceControl).toHaveBeenCalledWith("timeouts/t1");
    expect(fetchTypedFromServiceControl).toHaveBeenCalledWith("timeouts/t1/history");
  });

  test("a 404 marks the timeout as not found", async () => {
    serve({ details: new HttpError(404) });
    const store = useTimeoutDetailsStore();

    await store.load("t1");

    expect(store.notFound).toBe(true);
  });

  test("an action sends the displayed version and starts watching the operation", async () => {
    serve({ details: details(), operations: [{ status: "pending" }] });
    postToServiceControl.mockResolvedValue(post(202, { operationId: "op-1" }));
    const store = useTimeoutDetailsStore();
    await store.load("t1");

    await store.runAction("reschedule", { dueUtc: "2099-02-02T00:00:00.000Z" });

    expect(postToServiceControl).toHaveBeenCalledWith("timeouts/t1/reschedule", { expectedVersion: 3, dueUtc: "2099-02-02T00:00:00.000Z" });
    expect(store.operationPending).toBe(true);
    store.stopPolling();
  });

  test("a succeeded operation reloads the timeout and re-enables actions", async () => {
    const current = { details: details(), operations: [{ status: "pending" }, { status: "succeeded" }] };
    serve(current);
    postToServiceControl.mockResolvedValue(post(202, { operationId: "op-1" }));
    const store = useTimeoutDetailsStore();
    await store.load("t1");
    current.details = details({ version: 4 });

    await store.runAction("cancel");
    await vi.waitFor(() => expect(store.operationPending).toBe(false));

    expect(store.notice?.kind).toBe("success");
    expect(store.details?.version).toBe(4);
  });

  test("a rejected operation explains the reason", async () => {
    serve({ details: details(), operations: [{ status: "rejected", reason: "versionMismatch" }] });
    postToServiceControl.mockResolvedValue(post(202, { operationId: "op-1" }));
    const store = useTimeoutDetailsStore();
    await store.load("t1");

    await store.runAction("trigger");
    await vi.waitFor(() => expect(store.operationPending).toBe(false));

    expect(store.notice).toMatchObject({ kind: "error", message: describeRejection("versionMismatch") });
  });

  test("a pending operation reported by the API is watched after load", async () => {
    serve({ details: details({ pendingOperation: { operationId: "op-9", kind: "reschedule", requestedUtc: "2026-10-13T09:20:00Z" } }), operations: [{ status: "pending" }] });
    const store = useTimeoutDetailsStore();

    await store.load("t1");

    expect(store.operationId).toBe("op-9");
    store.stopPolling();
  });

  test("409 reloads the timeout and explains", async () => {
    const current = { details: details() };
    serve(current);
    postToServiceControl.mockResolvedValue(post(409));
    const store = useTimeoutDetailsStore();
    await store.load("t1");
    current.details = details({ version: 5 });

    await store.runAction("cancel");

    expect(store.details?.version).toBe(5);
    expect(store.notice).toMatchObject({ kind: "warning", title: "The timeout changed" });
    expect(store.notice?.message).toContain("version 3");
    expect(store.operationPending).toBe(false);
  });

  test("422 disables that action and asks for an endpoint upgrade", async () => {
    serve({ details: details() });
    postToServiceControl.mockResolvedValue(post(422));
    const store = useTimeoutDetailsStore();
    await store.load("t1");

    await store.runAction("reschedule", { dueUtc: "2099-02-02T00:00:00.000Z" });

    expect(store.unsupportedActions).toEqual(["reschedule"]);
    expect(store.notice?.message).toContain("Upgrade the endpoint");
  });

  test("403 reports missing permission", async () => {
    serve({ details: details() });
    postToServiceControl.mockResolvedValue(post(403));
    const store = useTimeoutDetailsStore();
    await store.load("t1");

    await store.runAction("cancel");

    expect(store.notice?.message).toContain("permission");
  });

  test("forget reports that the page should leave the timeout", async () => {
    serve({ details: details() });
    postToServiceControl.mockResolvedValue(post(200));
    const store = useTimeoutDetailsStore();
    await store.load("t1");

    expect(await store.runAction("forget")).toBe("forgotten");
    expect(postToServiceControl).toHaveBeenCalledWith("timeouts/t1/forget", { expectedVersion: 3 });
  });

  test("a network failure is reported and does not leave the store busy", async () => {
    serve({ details: details() });
    postToServiceControl.mockRejectedValue(new Error("offline"));
    const store = useTimeoutDetailsStore();
    await store.load("t1");

    await store.runAction("cancel");

    expect(store.notice?.kind).toBe("error");
    expect(store.submitting).toBeUndefined();
  });

  test("a known rejection reason is described and an unknown one is passed through", () => {
    expect(describeRejection("timeoutNotFound")).toContain("no longer exists");
    expect(describeRejection("somethingNew")).toContain("somethingNew");
    expect(describeRejection(undefined)).toBe("The endpoint rejected the change.");
  });
});
