import { defaultFetchSnapshot, EMPTY_SNAPSHOT } from "./snapshot.js";
import {
  convertCurrency,
  formatCurrency,
  getRate,
  type FormatOptions,
} from "./runtime.js";
import type {
  EleventyConfigLike,
  RateSnapshot,
  UniRatePluginOptions,
} from "./types.js";

export type {
  UniRatePluginOptions,
  RateSnapshot,
  EleventyConfigLike,
} from "./types.js";
export {
  convertCurrency,
  formatCurrency,
  getRate,
  UnknownCurrencyError,
} from "./runtime.js";
export type { FormatOptions } from "./runtime.js";
export { UniRateClient, UniRateError } from "./client.js";

const DEFAULT_BASE = "USD";
const DEFAULT_API = "https://api.unirateapi.com";

/**
 * Eleventy plugin that fetches a UniRate snapshot once at config time and
 * exposes it through shortcodes, filters, and `unirate` global data.
 *
 * Usage (.eleventy.js / eleventy.config.mjs):
 *
 *   import UniRatePlugin from "@unirate/eleventy";
 *   export default function (eleventyConfig) {
 *     eleventyConfig.addPlugin(UniRatePlugin, {
 *       apiKey: process.env.UNIRATE_API_KEY,
 *       baseCurrency: "USD",
 *       currencies: ["EUR", "GBP", "JPY"],
 *     });
 *   }
 *
 * Then in any template:
 *   {% currency 100, "USD", "EUR" %}
 *   {% rate "USD", "EUR" %}
 *   {{ 100 | currency("USD", "EUR") }}
 *   {{ "USD" | rate("EUR") }}
 *   {{ unirate.fetchedAt }}
 */
export default function unirateEleventyPlugin(
  eleventyConfig: EleventyConfigLike,
  options: UniRatePluginOptions = {},
): void {
  const apiKey = options.apiKey ?? process.env.UNIRATE_API_KEY;
  const baseCurrency = (options.baseCurrency ?? DEFAULT_BASE).toUpperCase();
  const apiBaseUrl = options.apiBaseUrl ?? DEFAULT_API;
  const failOnFetchError = options.failOnFetchError ?? true;
  const currencies = options.currencies?.map((c) => c.toUpperCase());
  const fetcher = options.fetchSnapshot ?? defaultFetchSnapshot;
  const prefix = options.shortcodePrefix ?? "";

  // Eleventy's addGlobalData accepts a thunk (sync or async function) which
  // it invokes once before the build. We use that to defer the network
  // call until Eleventy actually needs the data, so simply importing the
  // plugin (e.g. for typecheck) doesn't fire HTTP requests.
  let snapshotPromise: Promise<RateSnapshot> | null = null;
  const loadSnapshot = (): Promise<RateSnapshot> => {
    if (snapshotPromise) return snapshotPromise;
    snapshotPromise = (async () => {
      if (!apiKey) {
        const msg =
          "[@unirate/eleventy] No UniRate API key provided. Pass `apiKey` to the plugin or set UNIRATE_API_KEY.";
        if (failOnFetchError) throw new Error(msg);
        console.warn(msg + " Shipping empty rate snapshot.");
        return EMPTY_SNAPSHOT(baseCurrency);
      }
      try {
        const snap = await fetcher({ apiKey, baseCurrency, apiBaseUrl, currencies });
        return snap;
      } catch (err) {
        const msg = `[@unirate/eleventy] snapshot fetch failed: ${(err as Error).message}`;
        if (failOnFetchError) throw new Error(msg);
        console.warn(msg + " Shipping empty rate snapshot.");
        return EMPTY_SNAPSHOT(baseCurrency);
      }
    })();
    return snapshotPromise;
  };

  // Snapshot cache the sync shortcodes + filters read from. Filled by the
  // moment Eleventy first invokes the global-data thunk below — and that
  // happens before any template rendering. Eleventy 2.x and 3.x both await
  // async global-data thunks before rendering, so by template-render time
  // the cache is populated.
  let cachedSnapshot: RateSnapshot | null = null;
  const snap = (): RateSnapshot => cachedSnapshot ?? EMPTY_SNAPSHOT(baseCurrency);

  // ── Global data: { unirate: RateSnapshot } ───────────────────────────
  eleventyConfig.addGlobalData("unirate", async () => {
    const s = await loadSnapshot();
    cachedSnapshot = s;
    return s;
  });

  // ── Shortcodes (sync — supported by both Eleventy 2.x and 3.x) ────────
  const name = (n: string) =>
    prefix ? prefix + n.charAt(0).toUpperCase() + n.slice(1) : n;

  eleventyConfig.addShortcode(name("currency"), (...args: unknown[]) => {
    const [amount, from, to, opts] = args as [
      number,
      string,
      string,
      FormatOptions | undefined,
    ];
    try {
      const converted = convertCurrency(snap(), Number(amount), from, to);
      return formatCurrency(converted, to, opts ?? {});
    } catch {
      return formatCurrency(Number(amount), from, opts ?? {});
    }
  });

  eleventyConfig.addShortcode(name("rate"), (...args: unknown[]) => {
    const [from, to, precision] = args as [string, string, number | undefined];
    try {
      return getRate(snap(), from, to).toFixed(precision ?? 4);
    } catch {
      return "—";
    }
  });

  eleventyConfig.addShortcode(name("convert"), (...args: unknown[]) => {
    const [amount, from, to, precision] = args as [
      number,
      string,
      string,
      number | undefined,
    ];
    try {
      return convertCurrency(snap(), Number(amount), from, to).toFixed(precision ?? 2);
    } catch {
      return Number(amount).toFixed(precision ?? 2);
    }
  });

  // ── Filters (sync, share the snapshot cache) ─────────────────────────
  eleventyConfig.addFilter(name("currency"), (...args: unknown[]) => {
    const [amount, from, to, opts] = args as [
      number,
      string,
      string,
      FormatOptions | undefined,
    ];
    try {
      const converted = convertCurrency(snap(), Number(amount), from, to);
      return formatCurrency(converted, to, opts ?? {});
    } catch {
      return formatCurrency(Number(amount), from, opts ?? {});
    }
  });

  eleventyConfig.addFilter(name("rate"), (...args: unknown[]) => {
    const [from, to, precision] = args as [string, string, number | undefined];
    try {
      return getRate(snap(), from, to).toFixed(precision ?? 4);
    } catch {
      return "—";
    }
  });

  eleventyConfig.addFilter(name("convert"), (...args: unknown[]) => {
    const [amount, from, to, precision] = args as [
      number,
      string,
      string,
      number | undefined,
    ];
    try {
      return convertCurrency(snap(), Number(amount), from, to).toFixed(precision ?? 2);
    } catch {
      return Number(amount).toFixed(precision ?? 2);
    }
  });
}
