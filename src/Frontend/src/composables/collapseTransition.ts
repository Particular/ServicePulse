export function collapseTransitionHooks(gap: string) {
  return {
    onBeforeEnter(element: Element) {
      const target = element as HTMLElement;
      target.style.height = "0";
      target.style.marginTop = `-${gap}`;
    },
    onEnter(element: Element) {
      const target = element as HTMLElement;
      void target.offsetHeight;
      target.style.height = `${target.scrollHeight}px`;
      target.style.marginTop = "";
    },
    onAfterEnter(element: Element) {
      (element as HTMLElement).style.height = "";
    },
    onBeforeLeave(element: Element) {
      const target = element as HTMLElement;
      target.style.height = `${target.offsetHeight}px`;
    },
    onLeave(element: Element) {
      const target = element as HTMLElement;
      void target.offsetHeight;
      target.style.height = "0";
      target.style.marginTop = `-${gap}`;
    },
    onAfterLeave(element: Element) {
      const target = element as HTMLElement;
      target.style.height = "";
      target.style.marginTop = "";
    },
  };
}
