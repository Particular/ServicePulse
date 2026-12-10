<script setup lang="ts">
import { Comment, Fragment, isVNode, onMounted, onUnmounted, useTemplateRef, watch, type FunctionalComponent, type VNodeChild } from "vue";
import { faCircleCheck, faCircleExclamation, faCircleInfo, faTriangleExclamation, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import { storeToRefs } from "pinia";
import FAIcon from "@/components/FAIcon.vue";
import { useToastStore, type ToastType } from "@/stores/ToastStore";

const icons: Record<ToastType, { icon: IconDefinition; label: string }> = {
  success: { icon: faCircleCheck, label: "Success" },
  info: { icon: faCircleInfo, label: "Information" },
  warning: { icon: faTriangleExclamation, label: "Warning" },
  error: { icon: faCircleExclamation, label: "Error" },
};

const store = useToastStore();
const { toasts, toastHosts, toastHost } = storeToRefs(store);

const RenderContent: FunctionalComponent<{ render: () => VNodeChild }> = (props) => props.render();

function hasContent(nodes: VNodeChild): boolean {
  if (Array.isArray(nodes)) return nodes.some(hasContent);
  if (isVNode(nodes)) return nodes.type !== Comment && (nodes.type !== Fragment || hasContent(nodes.children as VNodeChild));
  return nodes !== null && nodes !== undefined && nodes !== false && nodes !== "";
}

const stack = useTemplateRef("stack");

function supportsPopover() {
  return typeof HTMLElement.prototype.showPopover === "function";
}

// Showing the popover again puts it above a dialog that opened after it; moving it in the DOM also hides it.
function showStack() {
  if (!supportsPopover() || !stack.value) return;
  if (stack.value.matches(":popover-open")) stack.value.hidePopover();
  stack.value.showPopover();
}

// Moving the stack takes focus out of it, and some browsers fire no focusout when that happens.
function releaseLostFocus() {
  for (const toast of toasts.value) store.resume(toast.id, "focus");
}

watch(
  toastHosts,
  (hosts, previous) => {
    if (hosts.at(-1) !== previous.at(-1)) releaseLostFocus();
    showStack();
  },
  { flush: "post" }
);

// Holds a leaving toast where it is on screen while the toasts above it slide down. Fixed, because the stack shrinks and clips around it.
function holdInPlace(element: Element) {
  const toast = element as HTMLElement;
  const { top, left, width } = toast.getBoundingClientRect();
  Object.assign(toast.style, { position: "fixed", top: `${top}px`, left: `${left}px`, width: `${width}px`, margin: "0" });
}

// Keeps the newest toast in view when the stack is taller than the window.
watch(
  () => toasts.value.at(-1)?.id,
  (newest) => {
    if (stack.value && newest !== undefined) stack.value.scrollTop = stack.value.scrollHeight;
  },
  { flush: "post" }
);

function onWindowBlur() {
  store.setWindowFocused(false);
}

function onWindowFocus() {
  store.setWindowFocused(true);
}

function onFocusIn(id: number, event: FocusEvent) {
  if ((event.target as Element).matches(":focus-visible")) store.pause(id, "focus");
}

function onFocusOut(id: number, event: FocusEvent) {
  const toast = event.currentTarget as HTMLElement;
  if (!toast.contains(event.relatedTarget as Node | null)) store.resume(id, "focus");
}

onMounted(() => {
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("focus", onWindowFocus);
  store.setWindowFocused(document.hasFocus());
  showStack();
});

onUnmounted(() => {
  window.removeEventListener("blur", onWindowBlur);
  window.removeEventListener("focus", onWindowFocus);
  store.clear();
});
</script>

<template>
  <Teleport :to="toastHost ?? 'body'">
    <div ref="stack" class="toast-stack" :popover="supportsPopover() ? 'manual' : undefined" role="region" aria-label="Notifications">
      <TransitionGroup name="toast-slide" @before-leave="holdInPlace">
        <div
          v-for="toast in toasts"
          :key="toast.id"
          class="toast show"
          :class="`toast-${toast.type}`"
          role="alert"
          aria-atomic="true"
          @mouseenter="store.pause(toast.id, 'hover')"
          @mouseleave="store.resume(toast.id, 'hover')"
          @focusin="onFocusIn(toast.id, $event)"
          @focusout="onFocusOut(toast.id, $event)"
        >
          <div class="toast-row">
            <FAIcon class="toast-icon" :icon="icons[toast.type].icon" size="lg" />
            <div class="toast-message">
              <span class="visually-hidden">{{ icons[toast.type].label }}:</span>
              <strong v-if="toast.title" class="toast-title">{{ toast.title }}</strong>
              <div v-if="toast.message">{{ toast.message }}</div>
              <RenderContent v-if="toast.content" :render="toast.content" />
              <div v-if="toast.actions && hasContent(toast.actions())" class="toast-actions">
                <RenderContent :render="toast.actions" />
              </div>
            </div>
            <button type="button" class="btn-close" aria-label="Close notification" @click="store.close(toast.id)"></button>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  inset: auto 0 0 auto;
  inline-size: auto;
  block-size: auto;
  max-block-size: 100dvh;
  z-index: 1090;
  margin: 0;
  padding: 1rem;
  padding-inline-start: 2rem;
  border: 0;
  background: none;
  color: var(--bs-body-color);
  font-family: var(--sp-font-family);
  font-weight: normal;
  line-height: var(--sp-line-height);
  text-align: start;
  white-space: normal;
  overflow: hidden auto;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-inline-size: 100%;
  pointer-events: none;
}

.toast {
  --bs-toast-max-width: 400px;
  --bs-toast-font-size: 14px;
  --bs-toast-bg: #fff;
  --bs-toast-color: var(--bs-body-color);
  --bs-toast-border-color: rgb(0 0 0 / 10%);
  --bs-toast-border-radius: var(--sp-radius-sm);
  --bs-toast-box-shadow: 0 1px 3px rgb(0 0 0 / 8%), 0 8px 24px rgb(0 0 0 / 12%);
  border-inline-start: 4px solid var(--toast-accent);
}

.toast-success {
  --toast-accent: var(--sp-success);
}

.toast-info {
  --toast-accent: var(--sp-info);
}

.toast-warning {
  --toast-accent: var(--sp-warning);
}

.toast-error {
  --toast-accent: var(--sp-danger);
}

.toast-row {
  display: flex;
  align-items: flex-start;
  gap: 12px;
  padding-block: 14px;
  padding-inline: 14px 12px;
}

.toast-icon {
  margin-block-start: 2px;
  color: var(--toast-accent);
}

.toast-message {
  flex: 1;
  min-inline-size: 0;
  overflow-wrap: break-word;
}

.toast-message :deep(a:not(.btn)) {
  color: inherit;
  text-decoration: underline;
}

.toast-actions {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-block-start: 10px;
}

/* An action put in the content instead of the actions slot still gets a line of its own. */
.toast-message :deep(.toast-action) {
  display: flex;
  inline-size: fit-content;
  margin-block-start: 10px;
}

.toast-actions :deep(.toast-action) {
  display: inline-block;
  margin-block-start: 0;
}

.toast-title {
  display: block;
  margin-block-end: 2px;
}

.btn-close {
  flex-shrink: 0;
}

.toast-slide-enter-active,
.toast-slide-leave-active,
.toast-slide-move {
  transition:
    opacity var(--sp-motion-duration) var(--sp-motion-ease),
    translate var(--sp-motion-duration) var(--sp-motion-ease),
    transform var(--sp-motion-duration) var(--sp-motion-ease);
}

.toast-slide-enter-from,
.toast-slide-leave-to {
  opacity: 0;
  translate: 24px 0;
}

@media (prefers-reduced-motion: reduce) {
  .toast-slide-enter-active,
  .toast-slide-leave-active,
  .toast-slide-move {
    transition: none;
  }
}

@media (width < 600px) {
  .toast-stack {
    inset-inline: 0;
    padding: 0;
    gap: 0;
  }

  .toast {
    --bs-toast-max-width: 100%;
    --bs-toast-border-radius: 0;
  }
}
</style>
