import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";
import useFetchWithAutoRefresh from "@/composables/autoRefresh";

function deferred() {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => (resolve = r));
  return { promise, resolve };
}

describe("useFetchWithAutoRefresh", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  test("a poll tick during a running fetch does not cancel it, and refreshes once the results are in", async () => {
    const slowFetch = deferred();
    const fetchFn = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(() => Promise.resolve()) // initial poll fetch on start
      .mockImplementationOnce(() => slowFetch.promise) // the user-initiated long query
      .mockImplementation(() => Promise.resolve());

    const { refreshNow, start, isRefreshing } = useFetchWithAutoRefresh("test", fetchFn, 1000);

    await start();
    await flushPromises();
    expect(fetchFn).toHaveBeenCalledTimes(1);

    const userQuery = refreshNow();
    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(isRefreshing.value).toBe(true);

    // The auto-refresh interval elapses while the user's query is still running
    await vi.advanceTimersByTimeAsync(1100);
    expect(fetchFn).toHaveBeenCalledTimes(2); // the running query was not disturbed

    slowFetch.resolve();
    await userQuery;
    await flushPromises();

    // The elapsed tick was honored once the results were in
    expect(fetchFn).toHaveBeenCalledTimes(3);
    expect(isRefreshing.value).toBe(false);
  });

  test("a poll tick still pending when the last user stops does not refresh after the fetch completes", async () => {
    const slowFetch = deferred();
    const fetchFn = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(() => slowFetch.promise)
      .mockImplementation(() => Promise.resolve());
    const { start, stop } = useFetchWithAutoRefresh("test", fetchFn, 1000);

    await start();
    await vi.advanceTimersByTimeAsync(1100);
    stop();
    slowFetch.resolve();
    await flushPromises();

    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  test("the next auto refresh time is exposed while polling and cleared when stopped", async () => {
    const fetchFn = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
    const { start, stop, nextRefreshAt } = useFetchWithAutoRefresh("test", fetchFn, 1000);

    expect(nextRefreshAt.value).toBeNull();

    await start();
    await flushPromises();

    expect(nextRefreshAt.value).not.toBeNull();
    expect(nextRefreshAt.value! - Date.now()).toBeGreaterThan(0);
    expect(nextRefreshAt.value! - Date.now()).toBeLessThanOrEqual(1000);

    stop();
    expect(nextRefreshAt.value).toBeNull();
  });

  test("a user-initiated refresh is never dropped while a fetch is running", async () => {
    const slowFetch = deferred();
    const fetchFn = vi
      .fn<() => Promise<void>>()
      .mockImplementationOnce(() => slowFetch.promise)
      .mockImplementation(() => Promise.resolve());

    const { refreshNow } = useFetchWithAutoRefresh("test", fetchFn, 0);

    const first = refreshNow();
    const second = refreshNow(); // e.g. the user changed a filter while the first query was running

    expect(fetchFn).toHaveBeenCalledTimes(2);

    slowFetch.resolve();
    await Promise.all([first, second]);
  });

  describe("an interval of 0", () => {
    test("stops polling without a timer, and refreshNow still fetches", async () => {
      const fetchFn = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      const { start, updateInterval, refreshNow, isActive, nextRefreshAt } = useFetchWithAutoRefresh("test", fetchFn, 1000);
      await start();
      await flushPromises();
      expect(fetchFn).toHaveBeenCalledTimes(1);

      updateInterval(0);
      await vi.advanceTimersByTimeAsync(60_000);

      expect(fetchFn).toHaveBeenCalledTimes(1);
      expect(vi.getTimerCount()).toBe(0);
      expect(isActive.value).toBe(false);
      expect(nextRefreshAt.value).toBeNull();
      await refreshNow();
      expect(fetchFn).toHaveBeenCalledTimes(2);
    });

    test("polls again when a positive interval is set while a user is started", async () => {
      const fetchFn = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      const { start, updateInterval, isActive } = useFetchWithAutoRefresh("test", fetchFn, 0);
      await start();
      await flushPromises();
      expect(isActive.value).toBe(false);
      expect(fetchFn).not.toHaveBeenCalled();

      updateInterval(1000);
      await flushPromises();
      expect(fetchFn).toHaveBeenCalledTimes(1);
      await vi.advanceTimersByTimeAsync(1100);

      expect(fetchFn.mock.calls.length).toBeGreaterThanOrEqual(2);
      expect(isActive.value).toBe(true);
    });

    test("a positive interval does not start polling before any user has started", async () => {
      const fetchFn = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      const { updateInterval, isActive } = useFetchWithAutoRefresh("test", fetchFn, 0);

      updateInterval(1000);
      await vi.advanceTimersByTimeAsync(5000);

      expect(fetchFn).not.toHaveBeenCalled();
      expect(isActive.value).toBe(false);
    });

    test("polling stays stopped after the last user stops and the next one starts", async () => {
      const fetchFn = vi.fn<() => Promise<void>>().mockResolvedValue(undefined);
      const { start, stop, updateInterval } = useFetchWithAutoRefresh("test", fetchFn, 1000);
      await start();
      updateInterval(0);
      stop();
      fetchFn.mockClear();

      await start();
      await vi.advanceTimersByTimeAsync(60_000);

      expect(fetchFn).not.toHaveBeenCalled();
    });
  });
});
