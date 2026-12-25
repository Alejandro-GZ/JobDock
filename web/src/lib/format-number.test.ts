import { describe, expect, it } from "vitest";
import { formatNumber } from "@/lib/format-number";

// The browser locale decides the decimal separator.
const format = (value: number) => formatNumber(value).replace(",", ".");

describe("formatNumber", () => {
  it("keeps small learning rates readable", () => {
    expect(format(0.0003)).toBe("0.0003");
    expect(format(0.00123456)).toBe("0.00123");
    expect(format(0.00001)).toBe("1e-5");
    expect(format(-0.0000125)).toBe("-1.25e-5");
  });
  it("keeps the usual precision for ordinary values", () => {
    expect(format(0)).toBe("0");
    expect(format(0.9473)).toBe("0.947");
    expect(format(84)).toBe("84");
    expect(format(1_250_000)).toMatch(/^1\.25\s?M$/);
  });
});
