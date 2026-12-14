<script setup lang="ts">
import { computed } from "vue";
import { useDateFormatter } from "@/composables/dateFormatter";
import { formatMigrationDateTime } from "@/composables/migrationDateFormat";
import { useTimestampZone } from "@/composables/timestampZone";

const props = defineProps<{ dateUtc: string }>();

const { formatDateTooltip } = useDateFormatter();
const { zone } = useTimestampZone();

const text = computed(() => formatMigrationDateTime(props.dateUtc, zone.value));
</script>

<template>
  <time :datetime="props.dateUtc" :title="formatDateTooltip(props.dateUtc)">{{ text }}</time>
</template>
