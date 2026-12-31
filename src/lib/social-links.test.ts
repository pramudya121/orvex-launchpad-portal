import { describe, expect, it } from "vitest";
import { normalizeSocial } from "./social-links";

describe("normalizeSocial", () => {
  it("turns handles and bare domains into https links", () => {
    expect(normalizeSocial("twitter", "@orvex")).toBe("https://x.com/orvex");
    expect(normalizeSocial("telegram", "t.me/orvex")).toBe("https://t.me/orvex");
    expect(normalizeSocial("website", "orvex.io")).toBe("https://orvex.io/");
    expect(normalizeSocial("website", "  ")).toBe("");
  });
  it("rejects unsafe or mismatched links", () => {
    expect(normalizeSocial("website", "javascript:alert(1)")).toBeNull();
    expect(normalizeSocial("website", "https://a.com@evil.com")).toBeNull();
    expect(normalizeSocial("twitter", "https://evil.com/orvex")).toBeNull();
  });
});
