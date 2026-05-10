import type { SpotMap } from "./symbol-mapping";

export type SpotResponse = {
  hlSymbol: string;
  name: string | null;
  exchange: string | null;
  source: SpotMap["source"];
  currency: "USD" | "KRW" | null;
  /** Spot price in USD (KRW converted). null if unsupported or fetch failed. */
  priceUsd: number | null;
  /** Native price (KRW for domestic, USD for foreign). */
  priceNative: number | null;
  marketStatus: string | null;
  localTradedAt: string | null;
  afterHoursUsd: number | null;
  error?: string;
};
