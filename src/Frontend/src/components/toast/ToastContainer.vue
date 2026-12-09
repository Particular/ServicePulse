<script setup lang="ts">
import { onMounted, onUnmounted, type FunctionalComponent, type VNodeChild } from "vue";
import { faCircleCheck, faCircleExclamation, faCircleInfo, faTriangleExclamation, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import FAIcon from "@/components/FAIcon.vue";
import { useToastStore, type ToastType } from "@/stores/ToastStore";

const icons: Record<ToastType, { icon: IconDefinition; label: string }> = {
  success: { icon: faCircleCheck, label: "Success" },
  info: { icon: faCircleInfo, label: "Information" },
  warning: { icon: faTriangleExclamation, label: "Warning" },
  error: { icon: faCircleExclamation, label: "Error" },
};

const store = useToastStore();

const RenderContent: FunctionalComponent<{ render: () => VNodeChild }> = (props) => props.render();

function onWindowBlur() {
  store.setWindowFocused(false);
}

function onWindowFocus() {
  store.setWindowFocused(true);
}

function onFocusOut(id: number, event: FocusEvent) {
  const toast = event.currentTarget as HTMLElement;
  if (!toast.contains(event.relatedTarget as Node | null)) store.resume(id, "focus");
}

onMounted(() => {
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("focus", onWindowFocus);
});

onUnmounted(() => {
  window.removeEventListener("blur", onWindowBlur);
  window.removeEventListener("focus", onWindowFocus);
  store.clear();
});
</script>

<template>
  <div class="toast-stack">
    <TransitionGroup name="toast-slide">
      <div
        v-for="toast in store.toasts"
        :key="toast.id"
        class="toast show"
        :class="`toast-${toast.type}`"
        role="alert"
        aria-atomic="true"
        @mouseenter="store.pause(toast.id, 'hover')"
        @mouseleave="store.resume(toast.id, 'hover')"
        @focusin="store.pause(toast.id, 'focus')"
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
</template>

<style scoped>
.toast-stack {
  position: fixed;
  right: 1rem;
  bottom: 1rem;
  z-index: 1090;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  max-width: 100%;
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
  --toast-action-color: var(--bs-body-color);
  --toast-action-border: rgb(0 0 0 / 20%);
  --toast-action-hover-bg: rgb(0 0 0 / 5%);
  --toast-action-primary-color: #fff;
  border-left: 4px solid var(--toast-accent);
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
  padding: 14px 12px 14px 14px;
}

.toast-icon {
  margin-top: 2px;
  color: var(--toast-accent);
}

.toast-message {
  flex: 1;
  min-width: 0;
  overflow-wrap: break-word;
}

.toast-message :deep(p) {
  margin-bottom: 0;
}

.toast-message :deep(a:not(.btn)) {
  color: inherit;
  text-decoration: underline;
}

.toast-message :deep(a.btn) {
  margin-top: 10px;
  margin-right: 8px;
  padding: 4px 12px;
  font-size: 13px;
  color: var(--toast-action-color);
  background-color: transparent;
  border: 1px solid var(--toast-action-border);
}

.toast-message :deep(a.btn:hover) {
  color: var(--toast-action-color);
  background-color: var(--toast-action-hover-bg);
  text-decoration: none;
}

.toast-message :deep(a.btn.btn-warning) {
  color: var(--toast-action-primary-color);
  background-color: var(--toast-accent);
  border-color: var(--toast-accent);
}

.toast-message :deep(a.btn.btn-warning:hover) {
  color: var(--toast-action-primary-color);
  background-color: var(--toast-accent);
  opacity: 0.9;
}

.toast-title {
  display: block;
  margin-bottom: 2px;
}

.btn-close {
  flex-shrink: 0;
  width: 0.75em;
  height: 0.75em;
  margin-top: 3px;
  background-size: 0.75em;
}

.toast-slide-enter-active,
.toast-slide-leave-active,
.toast-slide-move {
  transition:
    opacity var(--sp-motion-duration) var(--sp-motion-ease),
    transform var(--sp-motion-duration) var(--sp-motion-ease);
}

.toast-slide-enter-from,
.toast-slide-leave-to {
  opacity: 0;
  transform: translateX(24px);
}

@media (prefers-reduced-motion: reduce) {
  .toast-slide-enter-active,
  .toast-slide-leave-active,
  .toast-slide-move {
    transition: none;
  }
}

@media (max-width: 599px) {
  .toast-stack {
    right: 0;
    bottom: 0;
    left: 0;
    gap: 0;
  }

  .toast {
    --bs-toast-max-width: 100%;
    --bs-toast-border-radius: 0;
  }
}
</style>
