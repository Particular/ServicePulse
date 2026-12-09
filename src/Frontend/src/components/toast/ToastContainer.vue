<script setup lang="ts">
import { onMounted, onUnmounted, useTemplateRef, watch, type FunctionalComponent, type VNodeChild } from "vue";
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
const { toasts, toastHost } = storeToRefs(store);

const RenderContent: FunctionalComponent<{ render: () => VNodeChild }> = (props) => props.render();

const stack = useTemplateRef("stack");

function supportsPopover() {
  return typeof HTMLElement.prototype.showPopover === "function";
}

// Moving a popover in the DOM hides it, so show it again after each move.
function showStack() {
  if (supportsPopover() && stack.value && !stack.value.matches(":popover-open")) stack.value.showPopover();
}

watch(toastHost, showStack, { flush: "post" });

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
      <TransitionGroup name="toast-slide">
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
            </div>
            <button type="button" class="btn-close" aria-label="Close" @click="store.close(toast.id)"></button>
          </div>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>

<style scoped>
.toast-stack {
  position: fixed;
  inset: auto 1rem 1rem auto;
  inline-size: auto;
  block-size: auto;
  margin: 0;
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  overflow: visible;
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

.toast-message :deep(p) {
  margin-block-end: 0;
}

.toast-message :deep(a:not(.btn)) {
  color: inherit;
  text-decoration: underline;
}

.toast-message :deep(.toast-action) {
  --bs-btn-color: var(--bs-body-color);
  --bs-btn-bg: transparent;
  --bs-btn-border-color: rgb(0 0 0 / 20%);
  --bs-btn-hover-color: var(--bs-body-color);
  --bs-btn-hover-bg: rgb(0 0 0 / 5%);
  --bs-btn-hover-border-color: rgb(0 0 0 / 25%);
  --bs-btn-active-color: var(--bs-body-color);
  --bs-btn-active-bg: rgb(0 0 0 / 10%);
  --bs-btn-active-border-color: rgb(0 0 0 / 25%);
  margin-block-start: 10px;
  margin-inline-end: 8px;
}

.toast-message :deep(.toast-action-primary) {
  --bs-btn-color: #fff;
  --bs-btn-bg: var(--toast-accent);
  --bs-btn-border-color: var(--toast-accent);
  --bs-btn-hover-color: #fff;
  --bs-btn-hover-bg: color-mix(in srgb, var(--toast-accent) 85%, black);
  --bs-btn-hover-border-color: color-mix(in srgb, var(--toast-accent) 85%, black);
  --bs-btn-active-color: #fff;
  --bs-btn-active-bg: color-mix(in srgb, var(--toast-accent) 75%, black);
  --bs-btn-active-border-color: color-mix(in srgb, var(--toast-accent) 75%, black);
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
    inset-block-end: 0;
    gap: 0;
  }

  .toast {
    --bs-toast-max-width: 100%;
    --bs-toast-border-radius: 0;
  }
}
</style>
