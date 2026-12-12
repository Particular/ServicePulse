import { describe, expect, test } from "vitest";
import { decodeBase64Utf8, describePayload, encodeBase64Utf8, isoToUtcInput, payloadLanguage, utcInputToIso, validatePayloadText } from "./timeoutPayload";
import { shortTypeName } from "./timeoutFormat";

describe("timeout payload", () => {
  test.each([
    ["application/json", "json"],
    ["application/json; charset=utf-8", "json"],
    ["application/vnd.masstransit+json", "json"],
    ["text/xml", "xml"],
    ["application/xml", "xml"],
    ["application/atom+xml", "xml"],
    ["text/plain", undefined],
    ["application/x-protobuf", undefined],
    ["application/octet-stream", undefined],
  ])("renders %s as %s", (contentType, language) => {
    expect(payloadLanguage(contentType)).toBe(language);
  });

  test("decodes and pretty prints JSON", () => {
    const view = describePayload({ contentType: "application/json", bytes: encodeBase64Utf8('{"a":1,"name":"é"}') });
    expect(view).toEqual({ kind: "text", language: "json", contentType: "application/json", text: '{\n  "a": 1,\n  "name": "é"\n}' });
  });

  test("keeps XML text unchanged", () => {
    const xml = "<Order><Id>1</Id></Order>";
    expect(describePayload({ contentType: "text/xml", bytes: btoa(xml) })).toMatchObject({ kind: "text", language: "xml", text: xml });
  });

  test("reports an unsupported content type", () => {
    expect(describePayload({ contentType: "application/x-protobuf", bytes: "AAEC" })).toEqual({ kind: "unsupported", contentType: "application/x-protobuf", reason: "contentType" });
  });

  test("reports bytes that are not UTF-8 text", () => {
    expect(describePayload({ contentType: "application/json", bytes: btoa(String.fromCharCode(0xff, 0xfe, 0xfd)) })).toMatchObject({ kind: "unsupported", reason: "encoding" });
  });

  test("reports a missing payload", () => {
    expect(describePayload(undefined)).toEqual({ kind: "none" });
  });

  test("round trips UTF-8 through base64", () => {
    expect(decodeBase64Utf8(encodeBase64Utf8("héllo ✓"))).toBe("héllo ✓");
  });

  test("validates edited payload text", () => {
    expect(validatePayloadText("json", '{"a":1}')).toBeUndefined();
    expect(validatePayloadText("json", "{a:1")).toBe("The payload is not valid JSON.");
    expect(validatePayloadText("xml", "<a><b/></a>")).toBeUndefined();
    expect(validatePayloadText("xml", "<a><b></a>")).toBe("The payload is not well-formed XML.");
    expect(validatePayloadText("json", "  ")).toBe("The payload cannot be empty.");
  });

  test("reads a datetime-local value as UTC", () => {
    expect(utcInputToIso("2099-02-03T04:05")).toBe("2099-02-03T04:05:00.000Z");
    expect(utcInputToIso("")).toBeUndefined();
    expect(utcInputToIso("garbage")).toBeUndefined();
    expect(isoToUtcInput("2099-02-03T04:05:59Z")).toBe("2099-02-03T04:05");
  });

  test("shortens saga type names", () => {
    expect(shortTypeName("Sales.Sagas.OrderPolicy, Sales")).toBe("OrderPolicy");
    expect(shortTypeName("Sales.Sagas.Outer+Inner")).toBe("Inner");
    expect(shortTypeName("OrderPolicy")).toBe("OrderPolicy");
  });
});
