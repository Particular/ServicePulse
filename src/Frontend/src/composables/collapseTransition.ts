interface Frame {
  height: string;
  marginTop: string;
  paddingTop: string;
  opacity: string;
}

const properties = ["height", "marginTop", "paddingTop", "opacity"] as const;
const transitionStyle =
  "height var(--sp-motion-duration) var(--sp-motion-ease), margin-top var(--sp-motion-duration) var(--sp-motion-ease), padding-top var(--sp-motion-duration) var(--sp-motion-ease), opacity var(--sp-motion-duration) var(--sp-motion-ease)";
const fallbackDurationMs = 300;

const running = new WeakMap<Element, () => void>();
const interrupted = new WeakMap<Element, Frame>();
const lastSample = new WeakMap<Element, Frame>();

function prefersReducedMotion() {
  return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
}

function durationMs() {
  const value = getComputedStyle(document.documentElement).getPropertyValue("--sp-motion-duration").trim();
  const parsed = value.endsWith("ms") ? parseFloat(value) : value.endsWith("s") ? parseFloat(value) * 1000 : NaN;
  return Number.isFinite(parsed) ? parsed : fallbackDurationMs;
}

function stackGap(element: HTMLElement) {
  const parent = element.parentElement;
  const gap = parent ? parseFloat(getComputedStyle(parent).rowGap) : NaN;
  return Number.isFinite(gap) ? gap : 0;
}

function collapsedFrame(element: HTMLElement): Frame {
  return { height: "0px", marginTop: `${-stackGap(element)}px`, paddingTop: "0px", opacity: "0" };
}

function currentFrame(element: HTMLElement): Frame {
  const computed = getComputedStyle(element);
  return { height: `${element.offsetHeight}px`, marginTop: computed.marginTop, paddingTop: computed.paddingTop, opacity: computed.opacity };
}

function naturalFrame(element: HTMLElement): Frame {
  const saved = properties.map((property) => element.style[property]);
  properties.forEach((property) => (element.style[property] = ""));
  const frame = currentFrame(element);
  properties.forEach((property, index) => (element.style[property] = saved[index]));
  return frame;
}

function apply(element: HTMLElement, frame: Frame) {
  properties.forEach((property) => (element.style[property] = frame[property]));
}

function clear(element: HTMLElement) {
  properties.forEach((property) => (element.style[property] = ""));
  element.style.overflow = "";
  element.style.transition = "";
}

function stop(element: Element) {
  running.get(element)?.();
  running.delete(element);
}

function freeze(element: HTMLElement, from: Frame) {
  element.style.transition = "none";
  element.style.overflow = "hidden";
  apply(element, from);
  void element.offsetHeight;
}

function animate(element: HTMLElement, to: Frame, done: () => void) {
  void element.offsetHeight;
  let finished = false;
  let sampler = 0;
  const sample = () => {
    lastSample.set(element, currentFrame(element));
    sampler = requestAnimationFrame(sample);
  };
  const finish = () => {
    if (finished) {
      return;
    }
    finished = true;
    clearTimeout(timer);
    cancelAnimationFrame(sampler);
    element.removeEventListener("transitionend", onEnd);
    running.delete(element);
    clear(element);
    done();
  };
  const onEnd = (event: Event) => {
    if (event.target === element && (event as TransitionEvent).propertyName === "height") {
      finish();
    }
  };
  const timer = setTimeout(finish, durationMs() + 100);
  running.set(element, () => {
    finished = true;
    clearTimeout(timer);
    cancelAnimationFrame(sampler);
    element.removeEventListener("transitionend", onEnd);
  });
  element.addEventListener("transitionend", onEnd);
  element.style.transition = transitionStyle;
  apply(element, to);
  sample();
}

export const collapseTransitionHooks = {
  css: false,
  onBeforeEnter(element: Element) {
    const target = element as HTMLElement;
    if (prefersReducedMotion()) {
      return;
    }
    const from = interrupted.get(element) ?? collapsedFrame(target);
    interrupted.delete(element);
    freeze(target, from);
  },
  onEnter(element: Element, done: () => void) {
    const target = element as HTMLElement;
    if (prefersReducedMotion()) {
      done();
      return;
    }
    animate(target, naturalFrame(target), done);
  },
  onEnterCancelled(element: Element) {
    stop(element);
    interrupted.set(element, lastSample.get(element) ?? collapsedFrame(element as HTMLElement));
  },
  onLeave(element: Element, done: () => void) {
    const target = element as HTMLElement;
    if (prefersReducedMotion()) {
      done();
      return;
    }
    const from = interrupted.get(element) ?? currentFrame(target);
    interrupted.delete(element);
    freeze(target, from);
    animate(target, collapsedFrame(target), done);
  },
  onLeaveCancelled(element: Element) {
    stop(element);
    interrupted.set(element, lastSample.get(element) ?? naturalFrame(element as HTMLElement));
  },
};
