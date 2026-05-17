import { UniRateClient } from "./client.js";
import type { RateSnapshot, UniRatePluginOptions } from "./types.js";

export const EMPTY_SNAPSHOT = (base: string): RateSnapshot => ({
  base,
  rates: { [base]: 1 },
  fetchedAt: null,
});

export async function defaultFetchSnapshot(
  opts: Required<Pick<UniRatePluginOptions, "apiKey" | "baseCurrency" | "apiBaseUrl">> &
    Pick<UniRatePluginOptions, "currencies">,
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<RateSnapshot> {
  const client = new UniRateClient({
    apiKey: opts.apiKey,
    baseUrl: opts.apiBaseUrl,
    fetch: fetchImpl,
  });
  const { rates, fetchedAt } = await client.getRates(opts.baseCurrency, opts.currencies);
  return { base: opts.baseCurrency, rates, fetchedAt };
}
