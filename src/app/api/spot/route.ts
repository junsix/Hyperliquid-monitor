import { NextResponse } from "next/server";
import { MAPPING } from "@/lib/symbol-mapping";
import type { SpotResponse } from "@/lib/types";

export const revalidate = 30;

const NAVER_FOREIGN = "https://api.stock.naver.com/stock";
const NAVER_DOMESTIC =
  "https://polling.finance.naver.com/api/realtime/domestic/stock";
const NAVER_FX =
  "https://m.stock.naver.com/front-api/marketIndex/prices?category=exchange&reutersCode=FX_USDKRW&page=1&pageSize=10";

async function fetchJson<T>(url: string): Promise<T> {
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0" },
    next: { revalidate: 30 },
  });
  if (!r.ok) throw new Error(`HTTP ${r.status}`);
  return (await r.json()) as T;
}

const toNum = (s?: string | null) =>
  s == null ? null : Number(s.replace(/,/g, ""));

async function fetchForeign(code: string) {
  const d = await fetchJson<{
    stockName?: string;
    closePrice?: string;
    marketStatus?: string;
    localTradedAt?: string;
    overMarketPriceInfo?: { overMarketPrice?: string } | null;
    stockExchangeType?: { name?: string };
  }>(`${NAVER_FOREIGN}/${encodeURIComponent(code)}/basic`);
  if (!d.stockName) throw new Error("not found");
  return {
    name: d.stockName,
    exchange: d.stockExchangeType?.name ?? null,
    price: toNum(d.closePrice),
    afterHours: toNum(d.overMarketPriceInfo?.overMarketPrice),
    marketStatus: d.marketStatus ?? null,
    localTradedAt: d.localTradedAt ?? null,
  };
}

async function fetchDomestic(code: string) {
  const j = await fetchJson<{
    datas?: {
      stockName?: string;
      closePrice?: string;
      marketStatus?: string;
      localTradedAt?: string;
      stockExchangeType?: { name?: string };
    }[];
  }>(`${NAVER_DOMESTIC}/${encodeURIComponent(code)}`);
  const d = j.datas?.[0];
  if (!d?.stockName) throw new Error("not found");
  return {
    name: d.stockName,
    exchange: d.stockExchangeType?.name ?? null,
    price: toNum(d.closePrice),
    marketStatus: d.marketStatus ?? null,
    localTradedAt: d.localTradedAt ?? null,
  };
}

async function fetchUsdKrw(): Promise<number | null> {
  try {
    const j = await fetchJson<{
      result?: { closePrice: string }[];
    }>(NAVER_FX);
    return toNum(j.result?.[0]?.closePrice);
  } catch {
    return null;
  }
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbolsParam = url.searchParams.get("symbols");
  if (!symbolsParam) {
    return NextResponse.json({ error: "symbols query param required" }, { status: 400 });
  }
  const symbols = symbolsParam.split(",").map((s) => s.trim()).filter(Boolean);

  // Determine if we need FX (any domestic symbol).
  const hasDomestic = symbols.some(
    (s) => MAPPING[s]?.source === "naver-domestic",
  );
  const fxPromise: Promise<number | null> = hasDomestic
    ? fetchUsdKrw()
    : Promise.resolve(null);

  const fetchOne = async (hlSymbol: string): Promise<SpotResponse> => {
    const map = MAPPING[hlSymbol];
    const base: SpotResponse = {
      hlSymbol,
      name: null,
      exchange: null,
      source: map?.source ?? "unsupported",
      currency: null,
      priceUsd: null,
      priceNative: null,
      marketStatus: null,
      localTradedAt: null,
      afterHoursUsd: null,
    };
    if (!map) return { ...base, error: "no mapping" };
    if (map.source === "unsupported") return { ...base, error: map.reason };

    try {
      if (map.source === "naver-foreign") {
        const r = await fetchForeign(map.code);
        return {
          ...base,
          name: r.name,
          exchange: r.exchange,
          currency: "USD",
          priceUsd: r.price,
          priceNative: r.price,
          afterHoursUsd: r.afterHours,
          marketStatus: r.marketStatus,
          localTradedAt: r.localTradedAt,
        };
      }
      // domestic — convert KRW → USD
      const r = await fetchDomestic(map.code);
      const usdkrw = await fxPromise;
      const priceUsd =
        r.price != null && usdkrw && usdkrw > 0 ? r.price / usdkrw : null;
      return {
        ...base,
        name: map.name ?? r.name,
        exchange: r.exchange,
        currency: "KRW",
        priceUsd,
        priceNative: r.price,
        marketStatus: r.marketStatus,
        localTradedAt: r.localTradedAt,
      };
    } catch (e) {
      return { ...base, error: String(e instanceof Error ? e.message : e) };
    }
  };

  const results = await Promise.all(symbols.map(fetchOne));
  const usdkrw = await fxPromise;

  return NextResponse.json({
    fetchedAt: new Date().toISOString(),
    usdkrw,
    spots: Object.fromEntries(results.map((r) => [r.hlSymbol, r])),
  });
}
