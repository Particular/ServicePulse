<script setup lang="ts">
import { onMounted, onUnmounted, type FunctionalComponent, type VNodeChild } from "vue";
import { faCircleCheck, faCircleExclamation, faCircleInfo, faTriangleExclamation, type IconDefinition } from "@fortawesome/free-solid-svg-icons";
import FAIcon from "@/components/FAIcon.vue";
import { clearToasts, closeToast, pauseToast, resumeToast, setWindowFocused, toasts, type ToastType } from "./toastQueue";

const icons: Record<ToastType, { icon: IconDefinition; label: string }> = {
  success: { icon: faCircleCheck, label: "Success" },
  info: { icon: faCircleInfo, label: "Information" },
  warning: { icon: faTriangleExclamation, label: "Warning" },
  error: { icon: faCircleExclamation, label: "Error" },
};

const RenderContent: FunctionalComponent<{ render: () => VNodeChild }> = (props) => props.render();

function onWindowBlur() {
  setWindowFocused(false);
}

function onWindowFocus() {
  setWindowFocused(true);
}

function onFocusOut(id: number, event: FocusEvent) {
  const toast = event.currentTarget as HTMLElement;
  if (!toast.contains(event.relatedTarget as Node | null)) resumeToast(id, "focus");
}

onMounted(() => {
  window.addEventListener("blur", onWindowBlur);
  window.addEventListener("focus", onWindowFocus);
});

onUnmounted(() => {
  window.removeEventListener("blur", onWindowBlur);
  window.removeEventListener("focus", onWindowFocus);
  clearToasts();
});
</script>

<template>
  <div class="toast-stack">
    <TransitionGroup name="toast-slide">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast show"
        :class="`toast-${toast.type}`"
        role="alert"
        aria-atomic="true"
        @mouseenter="pauseToast(toast.id, 'hover')"
        @mouseleave="resumeToast(toast.id, 'hover')"
        @focusin="pauseToast(toast.id, 'focus')"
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
          <button type="button" class="btn-close btn-close-white" aria-label="Close" @click="closeToast(toast.id)"></button>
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
  flex-direction: column-reverse;
  gap: 1rem;
  max-width: 100%;
  pointer-events: none;
}

.toast {
  --bs-toast-max-width: 400px;
  --bs-toast-padding-x: 15px;
  --bs-toast-padding-y: 15px;
  --bs-toast-font-size: 14px;
  --bs-toast-color: #fff;
  --bs-toast-border-width: 0;
  --bs-toast-border-radius: 5px;
}

.toast-success {
  --bs-toast-bg: var(--sp-healthy);
}

.toast-info {
  --bs-toast-bg: var(--sp-info);
}

.toast-warning {
  --bs-toast-bg: var(--sp-warning);
}

.toast-error {
  --bs-toast-bg: var(--sp-danger);
}

.toast-row {
  display: flex;
  align-items: flex-start;
  gap: 10px;
  padding: var(--bs-toast-padding-y) var(--bs-toast-padding-x);
}

.toast-icon {
  margin-top: 2px;
}

.toast-message {
  flex: 1;
  min-width: 0;
  overflow-wrap: anywhere;
}

.toast-title {
  display: block;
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
  transform: translateX(20px);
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
    gap: 0.5rem;
  }

  .toast {
    --bs-toast-max-width: 100%;
    --bs-toast-border-radius: 0;
  }
}
</style>
