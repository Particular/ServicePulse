import parseContentType from "@/composables/contentTypeParser";
import type { CodeLanguage } from "@/components/codeEditorTypes";
import type { TimeoutPayload } from "@/resources/Timeout";

export type PayloadView = { kind: "none" } | { kind: "text"; language: Extract<CodeLanguage, "json" | "xml">; text: string; contentType: string } | { kind: "unsupported"; contentType: string; reason: "contentType" | "encoding" };

// ServicePulse renders only JSON and XML payloads; every other serializer output is shown as unsupported.
export function payloadLanguage(contentType: string | undefined): "json" | "xml" | undefined {
  const { language } = parseContentType(contentType);
  return language === "json" || language === "xml" ? language : undefined;
}

export function decodeBase64Utf8(base64: string): string {
  const binary = atob(base64);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
}

export function encodeBase64Utf8(text: string): string {
  const bytes = new TextEncoder().encode(text);
  let binary = "";
  bytes.forEach((b) => (binary += String.fromCharCode(b)));
  return btoa(binary);
}

export function describePayload(payload: TimeoutPayload | null | undefined): PayloadView {
  if (!payload) return { kind: "none" };
  const language = payloadLanguage(payload.contentType);
  if (!language) return { kind: "unsupported", contentType: payload.contentType, reason: "contentType" };
  try {
    return { kind: "text", language, contentType: payload.contentType, text: decodeBase64Utf8(payload.bytes) };
  } catch {
    return { kind: "unsupported", contentType: payload.contentType, reason: "encoding" };
  }
}

// CodeMirror stores line breaks as "\n", so text it returns after an edit may differ from the stored text only in line breaks.
export function isPayloadTextChanged(storedText: string, editedText: string): boolean {
  const normalize = (text: string) => text.replace(/\r\n?/g, "\n");
  return normalize(storedText) !== normalize(editedText);
}

// Returns an error message when the edited text is not well-formed for its content type.
export function validatePayloadText(language: "json" | "xml", text: string): string | undefined {
  if (text.trim() === "") return "The payload cannot be empty.";
  if (language === "json") {
    try {
      JSON.parse(text);
    } catch {
      return "The payload is not valid JSON.";
    }
    return undefined;
  }
  const doc = new DOMParser().parseFromString(text, "application/xml");
  return doc.getElementsByTagName("parsererror").length > 0 ? "The payload is not well-formed XML." : undefined;
}

// A datetime-local value is read as UTC, as the page labels it.
export function utcInputToIso(value: string): string | undefined {
  if (!value) return undefined;
  const date = new Date(`${value.length === 16 ? `${value}:00` : value}Z`);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

export function isoToUtcInput(iso: string | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? "" : date.toISOString().substring(0, 16);
}
