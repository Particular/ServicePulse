<script setup lang="ts">
withDefaults(
  defineProps<{
    id: string;
    value: boolean | null;
    disabled?: boolean;
    readonly?: boolean;
  }>(),
  { disabled: false }
);

const emit = defineEmits<{ toggle: [] }>();
</script>

<template>
  <div class="form-check form-switch">
    <input type="checkbox" role="switch" class="form-check-input" :id="`onoffswitch${id}`" :aria-label="id" :disabled="disabled" :checked="value ?? false" @click="(e) => (readonly ? e.preventDefault() : emit('toggle'))" />
  </div>
</template>

<style scoped>
.form-switch {
  font-size: 1.25rem;
}
</style>
