import dayjs from "@/utils/dayjs";
import { useDateFormatter } from "./dateFormatter";
import type { TimestampZone } from "./timestampZone";

const { formatDate } = useDateFormatter();
const dateOnly = "dddd, LL";

export function formatCopiesFrom(iso: string, zone: TimestampZone) {
  const instant = zone === "utc" ? dayjs.utc(iso) : dayjs.utc(iso).local();
  const midnight = instant.hour() + instant.minute() + instant.second() === 0;

  return formatDate(iso, { showLocalTime: zone === "local", showUtcTime: zone === "utc", format: midnight ? dateOnly : undefined });
}

export function formatDay(day: string) {
  return formatDate(`${day}T00:00:00Z`, { showLocalTime: false, showUtcTime: true, format: dateOnly });
}
