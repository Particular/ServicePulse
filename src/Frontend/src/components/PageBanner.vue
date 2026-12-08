<script setup lang="ts">
import { RouterLink, type RouteLocationRaw } from "vue-router";
import FAIcon from "@/components/FAIcon.vue";
import ExternalLink from "@/components/ExternalLink.vue";
import { faInfoCircle, faTriangleExclamation } from "@fortawesome/free-solid-svg-icons";

export interface BannerMessage {
  title: string;
  description: string;
}

withDefaults(
  defineProps<{
    message: BannerMessage;
    showAction?: boolean;
    actionLabel?: string;
    actionUrl?: string;
    dismissible?: boolean;
    severity?: "info" | "warning";
    actionTo?: RouteLocationRaw;
  }>(),
  { severity: "info" }
);

defineEmits<{
  action: [];
  dismiss: [];
}>();
</script>

<template>
  <div class="capability-banner" :class="`banner-${severity}`">
    <div class="banner-content">
      <FAIcon :icon="severity === 'warning' ? faTriangleExclamation : faInfoCircle" class="banner-icon" />
      <div class="banner-text">
        <strong>{{ message.title }}</strong>
        <p>{{ message.description }}</p>
      </div>
      <template v-if="showAction">
        <RouterLink v-if="actionTo" :to="actionTo" class="banner-link">{{ actionLabel ?? "Get Started" }}</RouterLink>
        <ExternalLink v-else-if="actionUrl" :href="actionUrl" class="banner-link">{{ actionLabel ?? "Get Started" }}</ExternalLink>
        <button v-else class="banner-link" @click="$emit('action')">
          {{ actionLabel ?? "Get Started" }}
        </button>
      </template>
      <button v-if="dismissible" type="button" class="btn-close banner-dismiss" aria-label="Dismiss" @click="$emit('dismiss')"></button>
    </div>
  </div>
</template>

<style scoped>
.capability-banner {
  background: linear-gradient(135deg, #f6f9fc 0%, #e9f2f9 100%);
  border: 1px solid #c3ddf5;
  border-left: 4px solid #007bff;
  border-radius: 8px;
  padding: 16px;
  margin-top: 1rem;
}

.capability-banner.banner-warning {
  background: #fffdf2;
  border-color: #f2e2b3;
  border-left-color: var(--bs-warning);
}

.banner-content {
  display: flex;
  align-items: flex-start;
  gap: 16px;
}

.banner-icon {
  font-size: 24px;
  flex-shrink: 0;
  color: #007bff;
}

.banner-warning .banner-icon {
  color: var(--bs-warning);
}

.banner-text {
  flex: 1;
}

.banner-text strong {
  display: block;
  margin-bottom: 4px;
  color: #333;
  font-size: 14px;
}

.banner-text p {
  margin: 0;
  color: #666;
  font-size: 13px;
  line-height: 1.5;
}

.banner-link {
  padding: 8px 16px;
  background-color: #007bff;
  color: white;
  border: none;
  border-radius: 4px;
  text-decoration: none;
  font-size: 14px;
  font-weight: 500;
  white-space: nowrap;
  align-self: center;
  transition: background-color 0.2s ease;
  cursor: pointer;
}

.banner-link:hover {
  background-color: #0056b3;
}

.banner-dismiss {
  flex-shrink: 0;
}
</style>
