import { describe, expect, it, vi } from "vitest";
import { defaultFetchSnapshot, EMPTY_SNAPSHOT } from "../src/snapshot.js";

describe("EMPTY_SNAPSHOT", () => {
  it("returns a snapshot with only the base currency and a null timestamp", () => {
    const s = EMPTY_SNAPSHOT("EUR");
    expect(s).toEqual({ base: "EUR", rates: { EUR: 1 }, fetchedAt: null });
  });
});

describe("defaultFetchSnapshot", () => {
  it("calls /api/rates with the base currency and returns a snapshot", async () => {
    const fetchImpl = vi.fn(
      async () =>
        new Response(JSON.stringify({ rates: { EUR: "0.925", GBP: "0.79" } }), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
    ) as unknown as typeof fetch;
    const snap = await defaultFetchSnapshot(
      {
        apiKey: "k",
        baseCurrency: "USD",
        apiBaseUrl: "https://api.unirateapi.com",
      },
      fetchImpl,
    );
    expect(snap.base).toBe("USD");
    expect(snap.rates).toEqual({ USD: 1, EUR: 0.925, GBP: 0.79 });
    expect(snap.fetchedAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it("passes the currency allowlist as a comma-joined `to` param", async () => {
    let observed: URL | null = null;
    const fetchImpl = (async (input: string | URL) => {
      observed = new URL(typeof input === "string" ? input : input.toString());
      return new Response(JSON.stringify({ rates: { EUR: "0.925" } }), { status: 200 });
    }) as unknown as typeof fetch;
    await defaultFetchSnapshot(
      {
        apiKey: "k",
        baseCurrency: "USD",
        apiBaseUrl: "https://api.unirateapi.com",
        currencies: ["EUR", "GBP"],
      },
      fetchImpl,
    );
    expect(observed!.searchParams.get("to")).toBe("EUR,GBP");
  });
});
