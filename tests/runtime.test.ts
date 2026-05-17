import { describe, expect, it } from "vitest";
import {
  convertCurrency,
  formatCurrency,
  getRate,
  UnknownCurrencyError,
} from "../src/runtime.js";
import type { RateSnapshot } from "../src/types.js";

const snap: RateSnapshot = {
  base: "USD",
  rates: { USD: 1, EUR: 0.925, GBP: 0.79 },
  fetchedAt: "2026-05-17T00:00:00.000Z",
};

describe("getRate", () => {
  it("returns 1 for a self-pair regardless of case", () => {
    expect(getRate(snap, "usd", "USD")).toBe(1);
  });

  it("derives a cross-pair from a single-base snapshot", () => {
    expect(getRate(snap, "EUR", "GBP")).toBeCloseTo(0.79 / 0.925, 8);
  });

  it("normalizes case for the from/to args", () => {
    expect(getRate(snap, "eur", "gbp")).toBeCloseTo(0.79 / 0.925, 8);
  });

  it("throws UnknownCurrencyError for codes absent from the snapshot", () => {
    expect(() => getRate(snap, "USD", "XXX")).toThrow(UnknownCurrencyError);
    expect(() => getRate(snap, "ZZZ", "USD")).toThrow(UnknownCurrencyError);
  });
});

describe("convertCurrency", () => {
  it("multiplies the amount by the derived rate", () => {
    expect(convertCurrency(snap, 100, "USD", "EUR")).toBeCloseTo(92.5, 6);
  });

  it("returns the amount unchanged for a self-pair", () => {
    expect(convertCurrency(snap, 100, "USD", "USD")).toBe(100);
  });
});

describe("formatCurrency", () => {
  it("renders using Intl by default", () => {
    const out = formatCurrency(92.5, "EUR");
    expect(out).toMatch(/92[.,]50/);
  });

  it("supports currencyDisplay: 'code'", () => {
    const out = formatCurrency(92.5, "EUR", { currencyDisplay: "code" });
    expect(out).toContain("EUR");
    expect(out).toMatch(/92[.,]50/);
  });

  it("locale: null skips Intl and returns plain '<amount> <code>'", () => {
    expect(formatCurrency(92.5, "EUR", { locale: null })).toBe("92.50 EUR");
  });

  it("still renders unknown ISO codes (Intl prefixes them as literal codes)", () => {
    const out = formatCurrency(1, "ZZZ");
    expect(out).toContain("ZZZ");
    expect(out).toMatch(/1[.,]00/);
  });

  it("locale: null fallback works for codes that would normally trip Intl", () => {
    expect(formatCurrency(1, "ZZZ", { locale: null })).toBe("1.00 ZZZ");
  });

  it("honors minimum/maximum fraction digits", () => {
    expect(formatCurrency(1, "USD", { minimumFractionDigits: 4, locale: null })).toBe(
      "1.0000 USD",
    );
  });
});
