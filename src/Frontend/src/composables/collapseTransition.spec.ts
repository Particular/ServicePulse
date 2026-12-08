import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { collapseTransitionHooks } from "@/composables/collapseTransition";

function setup({ gap = "10px", natural = 40 }: { gap?: string; natural?: number } = {}) {
  const parent = document.createElement("div");
  parent.style.display = "grid";
  parent.style.rowGap = gap;
  const element = document.createElement("div");
  parent.appendChild(element);
  document.body.appendChild(parent);
  Object.defineProperty(element, "offsetHeight", { configurable: true, get: () => parseFloat(element.style.height || `${natural}`) });
  return { parent, element };
}

describe("collapseTransitionHooks", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    document.body.innerHTML = "";
  });

  test("turns off the CSS transition classes", () => {
    expect(collapseTransitionHooks.css).toBe(false);
  });

  test("enter starts collapsed, cancelling the gap that the parent adds, and ends at its natural height", () => {
    const { element } = setup({ gap: "10px", natural: 40 });
    const done = vi.fn();

    collapseTransitionHooks.onBeforeEnter(element);
    expect(element.style.height).toBe("0px");
    expect(element.style.marginTop).toBe("-10px");
    expect(element.style.opacity).toBe("0");

    collapseTransitionHooks.onEnter(element, done);
    expect(element.style.height).toBe("40px");
    expect(element.style.opacity).toBe("1");
    expect(done).not.toHaveBeenCalled();

    vi.advanceTimersByTime(500);
    expect(done).toHaveBeenCalledTimes(1);
    expect(element.getAttribute("style") ?? "").toBe("");
  });

  test("reads the gap from the parent every time, so a changed gap needs no change to the caller", () => {
    const { parent, element } = setup({ gap: "10px" });
    parent.style.rowGap = "24px";

    collapseTransitionHooks.onBeforeEnter(element);

    expect(element.style.marginTop).toBe("-24px");
  });

  test("a parent without a gap adds no margin offset", () => {
    const { parent, element } = setup();
    parent.style.rowGap = "";
    parent.style.display = "block";

    collapseTransitionHooks.onBeforeEnter(element);

    expect(element.style.marginTop).toBe("0px");
  });

  test("leave animates to collapsed and then reports done", () => {
    const { element } = setup({ gap: "10px", natural: 40 });
    const done = vi.fn();

    collapseTransitionHooks.onLeave(element, done);

    expect(element.style.height).toBe("0px");
    expect(element.style.marginTop).toBe("-10px");
    expect(element.style.opacity).toBe("0");
    vi.advanceTimersByTime(500);
    expect(done).toHaveBeenCalledTimes(1);
    expect(element.getAttribute("style") ?? "").toBe("");
  });

  test("opening again while it collapses starts from the current height and not from zero", () => {
    const { element } = setup({ natural: 40 });
    const leaveDone = vi.fn();
    collapseTransitionHooks.onLeave(element, leaveDone);
    element.style.height = "18px";
    element.style.opacity = "0.4";
    vi.advanceTimersByTime(20);
    element.style.display = "none";

    collapseTransitionHooks.onLeaveCancelled(element);
    collapseTransitionHooks.onBeforeEnter(element);

    expect(element.style.height).toBe("18px");
    expect(element.style.opacity).toBe("0.4");
    vi.advanceTimersByTime(500);
    expect(leaveDone).not.toHaveBeenCalled();
  });

  test("closing again while it expands starts from the current height", () => {
    const { element } = setup({ natural: 40 });
    collapseTransitionHooks.onBeforeEnter(element);
    collapseTransitionHooks.onEnter(element, vi.fn());
    element.style.height = "25px";
    vi.advanceTimersByTime(20);

    collapseTransitionHooks.onEnterCancelled(element);
    const done = vi.fn();
    collapseTransitionHooks.onLeave(element, done);

    expect(element.style.height).toBe("0px");
    expect(element.style.transition).toContain("height");
    vi.advanceTimersByTime(500);
    expect(done).toHaveBeenCalledTimes(1);
  });

  test("changes at once when the user prefers reduced motion", () => {
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    const { element } = setup();
    const enterDone = vi.fn();
    const leaveDone = vi.fn();

    collapseTransitionHooks.onBeforeEnter(element);
    collapseTransitionHooks.onEnter(element, enterDone);
    collapseTransitionHooks.onLeave(element, leaveDone);

    expect(enterDone).toHaveBeenCalledTimes(1);
    expect(leaveDone).toHaveBeenCalledTimes(1);
    expect(element.getAttribute("style") ?? "").toBe("");
  });
});
