import type { TimestampZone } from "./timestampZone";

export function formatCopiesFrom(iso: string, zone: TimestampZone) {
  const date = new Date(iso);
  const timeZone = zone === "utc" ? "UTC" : undefined;
  const midnight = zone === "utc" ? date.getUTCHours() + date.getUTCMinutes() + date.getUTCSeconds() === 0 : date.getHours() + date.getMinutes() + date.getSeconds() === 0;

  return new Intl.DateTimeFormat(undefined, midnight ? { dateStyle: "medium", timeZone } : { dateStyle: "medium", timeStyle: "short", timeZone }).format(date);
}

export function formatInstant(iso: string, zone: TimestampZone) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: zone === "utc" ? "UTC" : undefined }).format(new Date(iso));
}

export function formatDay(day: string) {
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
}
