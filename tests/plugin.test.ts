import { describe, expect, it, vi, beforeEach } from "vitest";
import unirateEleventyPlugin from "../src/index.js";
import type { EleventyConfigLike, RateSnapshot } from "../src/types.js";

const FIXTURE_SNAPSHOT: RateSnapshot = {
  base: "USD",
  rates: { USD: 1, EUR: 0.925, GBP: 0.79, JPY: 147.32 },
  fetchedAt: "2026-05-17T00:00:00.000Z",
};

/**
 * Minimal in-memory Eleventy config double. Records every register call so
 * tests can drive the registered shortcodes/filters/data thunks directly.
 */
function fakeEleventyConfig() {
  const shortcodes = new Map<string, (...a: unknown[]) => unknown>();
  const filters = new Map<string, (...a: unknown[]) => unknown>();
  const globals = new Map<string, unknown>();
  const cfg: EleventyConfigLike = {
    addShortcode(name, fn) {
      shortcodes.set(name, fn);
      return undefined;
    },
    addFilter(name, fn) {
      filters.set(name, fn);
      return undefined;
    },
    addGlobalData(name, value) {
      globals.set(name, value);
      return undefined;
    },
  };
  return { cfg, shortcodes, filters, globals };
}

/**
 * Loads the snapshot via the registered global-data thunk and then yields
 * to the microtask queue so the plugin's filter-side cache fills.
 */
async function primeSnapshot(globals: Map<string, unknown>) {
  const thunk = globals.get("unirate") as () => Promise<RateSnapshot>;
  const snap = await thunk();
  // Two awaits = flush the chained .then handlers inside the plugin.
  await Promise.resolve();
  await Promise.resolve();
  return snap;
}

describe("eleventy plugin registration", () => {
  it("registers global data, shortcodes, and filters", async () => {
    const { cfg, shortcodes, filters, globals } = fakeEleventyConfig();
    unirateEleventyPlugin(cfg, {
      apiKey: "k",
      fetchSnapshot: async () => FIXTURE_SNAPSHOT,
    });
    expect([...globals.keys()]).toEqual(["unirate"]);
    expect([...shortcodes.keys()].sort()).toEqual(["convert", "currency", "rate"]);
    expect([...filters.keys()].sort()).toEqual(["convert", "currency", "rate"]);
  });

  it("namespaces shortcode/filter names when shortcodePrefix is set", () => {
    const { cfg, shortcodes, filters } = fakeEleventyConfig();
    unirateEleventyPlugin(cfg, {
      apiKey: "k",
      shortcodePrefix: "unirate",
      fetchSnapshot: async () => FIXTURE_SNAPSHOT,
    });
    expect([...shortcodes.keys()].sort()).toEqual([
      "unirateConvert",
      "unirateCurrency",
      "unirateRate",
    ]);
    expect([...filters.keys()].sort()).toEqual([
      "unirateConvert",
      "unirateCurrency",
      "unirateRate",
    ]);
  });
});

describe("global data thunk", () => {
  it("returns the fetched snapshot", async () => {
    const { cfg, globals } = fakeEleventyConfig();
    unirateEleventyPlugin(cfg, {
      apiKey: "k",
      fetchSnapshot: async () => FIXTURE_SNAPSHOT,
    });
    const snap = await primeSnapshot(globals);
    expect(snap).toEqual(FIXTURE_SNAPSHOT);
  });

  it("only invokes the fetcher once across repeated global-data reads", async () => {
    const { cfg, globals } = fakeEleventyConfig();
    const fetcher = vi.fn(async () => FIXTURE_SNAPSHOT);
    unirateEleventyPlugin(cfg, { apiKey: "k", fetchSnapshot: fetcher });
    const thunk = globals.get("unirate") as () => Promise<RateSnapshot>;
    await thunk();
    await thunk();
    await thunk();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
});

describe("shortcodes", () => {
  let shortcodes: Map<string, (...a: unknown[]) => unknown>;

  beforeEach(async () => {
    const fake = fakeEleventyConfig();
    unirateEleventyPlugin(fake.cfg, {
      apiKey: "k",
      fetchSnapshot: async () => FIXTURE_SNAPSHOT,
    });
    shortcodes = fake.shortcodes;
    await primeSnapshot(fake.globals);
  });

  it("currency: converts and formats with Intl by default", () => {
    const out = shortcodes.get("currency")!(100, "USD", "EUR") as string;
    expect(out).toMatch(/92[.,]50/);
  });

  it("currency: supports format options", () => {
    const out = shortcodes.get("currency")!(100, "USD", "EUR", {
      currencyDisplay: "code",
    }) as string;
    expect(out).toContain("EUR");
  });

  it("currency: falls back to formatting the source amount on bad input", () => {
    const out = shortcodes.get("currency")!(100, "USD", "XXX", {
      locale: null,
    }) as string;
    expect(out).toBe("100.00 USD");
  });

  it("rate: emits the rate at the given precision", () => {
    expect(shortcodes.get("rate")!("USD", "EUR")).toBe("0.9250");
    expect(shortcodes.get("rate")!("USD", "EUR", 6)).toBe("0.925000");
  });

  it("rate: derives cross-pairs", () => {
    const out = shortcodes.get("rate")!("EUR", "GBP", 6) as string;
    expect(Number(out)).toBeCloseTo(0.79 / 0.925, 6);
  });

  it("rate: returns em-dash for unknown codes", () => {
    expect(shortcodes.get("rate")!("USD", "XXX")).toBe("—");
  });

  it("convert: emits the converted amount as a fixed-precision string", () => {
    expect(shortcodes.get("convert")!(100, "USD", "EUR")).toBe("92.50");
    expect(shortcodes.get("convert")!(100, "USD", "EUR", 4)).toBe("92.5000");
  });
});

describe("filters", () => {
  let filters: Map<string, (...a: unknown[]) => unknown>;

  beforeEach(async () => {
    const fake = fakeEleventyConfig();
    unirateEleventyPlugin(fake.cfg, {
      apiKey: "k",
      fetchSnapshot: async () => FIXTURE_SNAPSHOT,
    });
    filters = fake.filters;
    await primeSnapshot(fake.globals);
  });

  it("currency filter: synchronous Intl format", () => {
    const out = filters.get("currency")!(100, "USD", "EUR") as string;
    expect(out).toMatch(/92[.,]50/);
  });

  it("rate filter: synchronous fixed-precision string", () => {
    expect(filters.get("rate")!("USD", "EUR")).toBe("0.9250");
  });

  it("convert filter: synchronous fixed-precision string", () => {
    expect(filters.get("convert")!(100, "USD", "EUR")).toBe("92.50");
  });
});

describe("error handling", () => {
  it("throws when no api key is provided and failOnFetchError is true (default)", async () => {
    const { cfg, globals } = fakeEleventyConfig();
    const prev = process.env.UNIRATE_API_KEY;
    delete process.env.UNIRATE_API_KEY;
    try {
      unirateEleventyPlugin(cfg, {
        // Provide a fetcher so it would succeed if api key check was deferred.
        fetchSnapshot: async () => FIXTURE_SNAPSHOT,
      });
      const thunk = globals.get("unirate") as () => Promise<RateSnapshot>;
      await expect(thunk()).rejects.toThrow(/No UniRate API key/);
    } finally {
      if (prev !== undefined) process.env.UNIRATE_API_KEY = prev;
    }
  });

  it("returns an empty snapshot when failOnFetchError is false and the fetcher throws", async () => {
    const { cfg, globals } = fakeEleventyConfig();
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    unirateEleventyPlugin(cfg, {
      apiKey: "k",
      failOnFetchError: false,
      fetchSnapshot: async () => {
        throw new Error("network down");
      },
    });
    const thunk = globals.get("unirate") as () => Promise<RateSnapshot>;
    const snap = await thunk();
    expect(snap).toEqual({ base: "USD", rates: { USD: 1 }, fetchedAt: null });
    expect(warn).toHaveBeenCalled();
    warn.mockRestore();
  });

  it("throws by default when the fetcher errors and failOnFetchError is unset", async () => {
    const { cfg, globals } = fakeEleventyConfig();
    unirateEleventyPlugin(cfg, {
      apiKey: "k",
      fetchSnapshot: async () => {
        throw new Error("kaboom");
      },
    });
    const thunk = globals.get("unirate") as () => Promise<RateSnapshot>;
    await expect(thunk()).rejects.toThrow(/kaboom/);
  });

  it("forwards baseCurrency, allowlist, and apiBaseUrl into the fetcher", async () => {
    const { cfg, globals } = fakeEleventyConfig();
    const fetcher = vi.fn(async () => FIXTURE_SNAPSHOT);
    unirateEleventyPlugin(cfg, {
      apiKey: "k",
      baseCurrency: "eur",
      currencies: ["usd", "gbp"],
      apiBaseUrl: "https://example.test",
      fetchSnapshot: fetcher,
    });
    await primeSnapshot(globals);
    expect(fetcher).toHaveBeenCalledWith({
      apiKey: "k",
      baseCurrency: "EUR",
      apiBaseUrl: "https://example.test",
      currencies: ["USD", "GBP"],
    });
  });
});
