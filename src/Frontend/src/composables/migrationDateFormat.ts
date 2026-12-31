import type { TimestampZone } from "./timestampZone";

export function formatMigrationDateTime(iso: string, zone: TimestampZone, locale?: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short", timeZone: zone === "utc" ? "UTC" : undefined }).format(new Date(iso));
}

export function formatDay(day: string, locale?: string) {
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
