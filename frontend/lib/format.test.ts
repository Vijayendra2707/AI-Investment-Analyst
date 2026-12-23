import { describe, expect, it } from "vitest";

import {
  DASH,
  formatCompact,
  formatPrice,
  formatRatioPercent,
  formatSignedPercent,
  hostname,
  safeUrl,
  trendClass,
} from "./format";

describe("format", () => {
  it("never invents numbers for missing values", () => {
    for (const value of [null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(formatPrice(value)).toBe(DASH);
      expect(formatCompact(value)).toBe(DASH);
      expect(formatRatioPercent(value)).toBe(DASH);
      expect(formatSignedPercent(value)).toBe(DASH);
    }
  });

  it("formats currency, ratios and signs", () => {
    expect(formatPrice(149.3, "USD")).toBe("$149.30");
    expect(formatPrice(1387.5, "INR")).toBe("₹1,387.50");
    expect(formatCompact(3_600_000_000_000, "USD")).toBe("$3.6T");
    expect(formatRatioPercent(0.556)).toBe("55.6%");
    expect(formatSignedPercent(3.912)).toBe("+3.91%");
    expect(formatSignedPercent(-1.25)).toBe("-1.25%");
  });

  it("falls back gracefully for unknown currency codes", () => {
    expect(formatPrice(10, "NOT-A-CURRENCY")).toBe("10.00");
  });

  it("only allows http(s) links from external content", () => {
    expect(safeUrl("https://news.example/a")).toBe("https://news.example/a");
    expect(safeUrl("javascript:alert(1)")).toBeNull();
    expect(safeUrl("data:text/html,hi")).toBeNull();
    expect(safeUrl("not a url")).toBeNull();
    expect(safeUrl(null)).toBeNull();
  });

  it("extracts hostnames and trend classes", () => {
    expect(hostname("https://www.reuters.com/x")).toBe("reuters.com");
    expect(trendClass(1)).toBe("text-positive");
    expect(trendClass(-1)).toBe("text-negative");
    expect(trendClass(0)).toBe("text-muted-foreground");
  });
});
