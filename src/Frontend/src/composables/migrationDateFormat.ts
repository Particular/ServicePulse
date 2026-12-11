import dayjs from "@/utils/dayjs";
import type { TimestampZone } from "./timestampZone";

export function formatCopiesFrom(iso: string, zone: TimestampZone, locale?: string) {
  const instant = zone === "utc" ? dayjs.utc(iso) : dayjs.utc(iso).local();
  const midnight = instant.hour() + instant.minute() + instant.second() === 0;

  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: midnight ? undefined : "short", timeZone: zone === "utc" ? "UTC" : undefined }).format(new Date(iso));
}

export function formatDay(day: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
