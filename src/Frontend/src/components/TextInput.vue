<script setup lang="ts">
// Attributes such as aria-label, placeholder and disabled fall through to the input.
const model = defineModel<string>({ required: true });
</script>

<template>
  <input v-model="model" type="text" class="form-control" />
</template>
