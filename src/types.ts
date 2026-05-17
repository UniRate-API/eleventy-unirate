export interface UniRatePluginOptions {
  /** UniRate API key. Required. Read from `UNIRATE_API_KEY` env var if omitted. */
  apiKey?: string;

  /**
   * Base currency the rate snapshot is keyed against. All build-time rates
   * are stored as `base → other`. Cross-pair conversions are derived from
   * the snapshot, so picking a single base keeps the snapshot small.
   * Defaults to "USD".
   */
  baseCurrency?: string;

  /**
   * Quote currencies to pre-fetch at build time. If omitted, all currencies
   * UniRate supports are fetched (one /api/rates call, no `to` param).
   * Pass an explicit list to shrink the bundled snapshot.
   */
  currencies?: string[];

  /**
   * Override the API host. Useful for the test mock and self-hosted setups.
   * Defaults to `https://api.unirateapi.com`.
   */
  apiBaseUrl?: string;

  /**
   * If `true` (default), the Eleventy build errors when the snapshot fetch
   * fails. If `false`, the plugin logs a warning and ships an empty
   * snapshot so shortcodes fall back to displaying the source amount and
   * the build still completes.
   */
  failOnFetchError?: boolean;

  /**
   * Namespace prefix for shortcodes and filters. Defaults to `""` (so
   * shortcodes register as `currency`, `rate`, `convert` and filters as
   * `currency`, `rate`, `convert`). Set to e.g. `"unirate"` to register
   * them as `unirateCurrency`, `unirateRate`, `unirateConvert`.
   */
  shortcodePrefix?: string;

  /**
   * Override the snapshot fetcher. Tests pass a stub; production builds
   * leave this unset so the bundled UniRate client is used.
   */
  fetchSnapshot?: (opts: {
    apiKey: string;
    baseCurrency: string;
    apiBaseUrl: string;
    currencies?: string[];
  }) => Promise<RateSnapshot>;
}

export interface RateSnapshot {
  base: string;
  rates: Record<string, number>;
  fetchedAt: string | null;
}

/**
 * Subset of the Eleventy config object the plugin touches. Typed
 * structurally so the plugin works against both Eleventy 2.x and 3.x
 * without a hard `@11ty/eleventy` import (it's a peer dep).
 */
export interface EleventyConfigLike {
  addShortcode(name: string, fn: (...args: unknown[]) => string): unknown;
  addFilter(name: string, fn: (...args: unknown[]) => unknown): unknown;
  addGlobalData(name: string, value: unknown): unknown;
}
