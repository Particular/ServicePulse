<script setup lang="ts">
import { storeToRefs } from "pinia";
import { useTimeoutsStore } from "@/stores/TimeoutsStore";

const store = useTimeoutsStore();
const { protocolSupported } = storeToRefs(store);
void store.ensureProtocol();
</script>

<template>
  <div class="container">
    <div class="row">
      <div class="col-sm-12 padded"><h1>Timeouts</h1></div>
    </div>
    <p v-if="protocolSupported === false" role="note">Saga timeout management is not available. ServiceControl does not report the saga-timeouts protocol.</p>
  </div>
</template>
