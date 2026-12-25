import { describe, expect, it } from "vitest";
import { decodeBase64Bytes } from "./live-logs";

describe("live logs", () => {
  it("decodes the byte-safe SSE payload", () => {
    expect(new TextDecoder().decode(decodeBase64Bytes("aGVsbG8="))).toBe("hello");
  });
});
