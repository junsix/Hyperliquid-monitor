"use client";

import { useMemo, useState } from "react";
import { useHyperliquidXyz, useSpotPrices } from "@/lib/hooks";
import type { SupportedMap } from "@/lib/symbol-mapping";

type Row = {
  hlSymbol: string;
  ticker: string; // without "xyz:" prefix
  name: string;
  exchange: string;
  isDomestic: boolean;
  perp: number | null;
  spotUsd: number | null;
  basisPct: number | null;
  fundingPct: number | null; // 8h funding equivalent? Hyperliquid funding is 1h. Display raw hourly %.
  marketStatus: string | null;
};

type SortKey = "ticker" | "name" | "perp" | "spotUsd" | "basisPct" | "fundingPct";

export default function BasisTable({
  supported,
}: {
  supported: { hlSymbol: string; map: SupportedMap }[];
}) {
  const symbols = useMemo(() => supported.map((s) => s.hlSymbol), [supported]);
  const { mids, ctx } = useHyperliquidXyz();
  const { spots, usdkrw, fetchedAt, loading, error } = useSpotPrices(symbols);
  const [sortKey, setSortKey] = useState<SortKey>("basisPct");
  const [sortDesc, setSortDesc] = useState(true);

  const rows: Row[] = useMemo(() => {
    return supported.map(({ hlSymbol, map }): Row => {
      const ticker = hlSymbol.replace(/^xyz:/, "");
      const perp = mids[hlSymbol] ?? ctx[hlSymbol]?.markPx ?? null;
      const spot = spots[hlSymbol];
      const spotUsd = spot?.priceUsd ?? null;
      const basis =
        perp != null && spotUsd != null && spotUsd > 0
          ? ((perp - spotUsd) / spotUsd) * 100
          : null;
      const fundingHr = ctx[hlSymbol]?.funding ?? null;
      // Hyperliquid funding is hourly. Display as % per hour.
      const fundingPct = fundingHr != null ? fundingHr * 100 : null;
      const isDomestic = map.source === "naver-domestic";
      const name = spot?.name ?? map.name ?? ticker;
      const exchange =
        spot?.exchange ??
        (map.source === "naver-foreign" ? map.exchange ?? "" : "");
      return {
        hlSymbol,
        ticker,
        name,
        exchange: exchange || (isDomestic ? "KOSPI" : "—"),
        isDomestic,
        perp,
        spotUsd,
        basisPct: basis,
        fundingPct,
        marketStatus: spot?.marketStatus ?? null,
      };
    });
  }, [supported, mids, ctx, spots]);

  const sorted = useMemo(() => {
    const copy = [...rows];
    copy.sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (av == null && bv == null) return 0;
      if (av == null) return 1;
      if (bv == null) return -1;
      if (typeof av === "number" && typeof bv === "number") {
        return sortDesc ? bv - av : av - bv;
      }
      return sortDesc
        ? String(bv).localeCompare(String(av))
        : String(av).localeCompare(String(bv));
    });
    return copy;
  }, [rows, sortKey, sortDesc]);

  const handleSort = (k: SortKey) => {
    if (k === sortKey) setSortDesc((d) => !d);
    else {
      setSortKey(k);
      setSortDesc(true);
    }
  };

  const wsConnected = Object.keys(mids).length > 0;
  const ctxLoaded = Object.keys(ctx).length > 0;

  return (
    <div>
      <div className="mb-3 flex flex-wrap items-center gap-3 text-xs text-zinc-500 dark:text-zinc-400">
        <Pill ok={wsConnected} label="WS allMids" />
        <Pill ok={ctxLoaded} label="ctx (funding)" />
        <Pill ok={!loading && !error} label={`spot (n=${Object.keys(spots).length})`} />
        {usdkrw != null && <span>USD/KRW = {usdkrw.toFixed(2)}</span>}
        {fetchedAt && <span>spot fetched: {new Date(fetchedAt).toLocaleTimeString()}</span>}
        {error && <span className="text-red-500">{error}</span>}
      </div>
      <div className="overflow-x-auto rounded-lg border border-zinc-200 bg-white dark:border-zinc-800 dark:bg-zinc-900">
        <table className="min-w-full divide-y divide-zinc-200 text-sm dark:divide-zinc-800">
          <thead className="bg-zinc-50 text-xs uppercase tracking-wider text-zinc-500 dark:bg-zinc-800/50">
            <tr>
              <Th onClick={() => handleSort("ticker")} active={sortKey === "ticker"} desc={sortDesc}>
                Symbol
              </Th>
              <Th onClick={() => handleSort("name")} active={sortKey === "name"} desc={sortDesc}>
                Name
              </Th>
              <Th align="right" onClick={() => handleSort("perp")} active={sortKey === "perp"} desc={sortDesc}>
                Perp ($)
              </Th>
              <Th align="right" onClick={() => handleSort("spotUsd")} active={sortKey === "spotUsd"} desc={sortDesc}>
                Spot ($)
              </Th>
              <Th align="right" onClick={() => handleSort("basisPct")} active={sortKey === "basisPct"} desc={sortDesc}>
                Basis %
              </Th>
              <Th align="right" onClick={() => handleSort("fundingPct")} active={sortKey === "fundingPct"} desc={sortDesc}>
                Funding/h %
              </Th>
              <Th align="right">Market</Th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-100 dark:divide-zinc-800">
            {sorted.map((r) => (
              <tr key={r.hlSymbol} className="hover:bg-zinc-50 dark:hover:bg-zinc-800/40">
                <td className="px-3 py-2 font-mono text-zinc-900 dark:text-zinc-100">
                  {r.ticker}
                  {r.isDomestic && (
                    <span className="ml-1 rounded bg-amber-100 px-1 text-[10px] font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-300">
                      KRW
                    </span>
                  )}
                </td>
                <td className="px-3 py-2 text-zinc-700 dark:text-zinc-300">
                  <div>{r.name}</div>
                  <div className="text-xs text-zinc-400">{r.exchange}</div>
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {r.perp != null ? r.perp.toFixed(2) : "—"}
                </td>
                <td className="px-3 py-2 text-right font-mono tabular-nums text-zinc-900 dark:text-zinc-100">
                  {r.spotUsd != null ? r.spotUsd.toFixed(2) : "—"}
                </td>
                <td
                  className={`px-3 py-2 text-right font-mono tabular-nums ${
                    r.basisPct == null
                      ? "text-zinc-400"
                      : r.basisPct >= 0
                        ? "text-emerald-600 dark:text-emerald-400"
                        : "text-red-600 dark:text-red-400"
                  }`}
                >
                  {r.basisPct != null
                    ? `${r.basisPct >= 0 ? "+" : ""}${r.basisPct.toFixed(3)}%`
                    : "—"}
                </td>
                <td
                  className={`px-3 py-2 text-right font-mono tabular-nums text-xs ${
                    r.fundingPct == null
                      ? "text-zinc-400"
                      : r.fundingPct >= 0
                        ? "text-zinc-700 dark:text-zinc-300"
                        : "text-amber-600 dark:text-amber-400"
                  }`}
                >
                  {r.fundingPct != null
                    ? `${r.fundingPct >= 0 ? "+" : ""}${r.fundingPct.toFixed(4)}%`
                    : "—"}
                </td>
                <td className="px-3 py-2 text-right text-xs text-zinc-500">
                  {r.marketStatus ?? "—"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-3 text-xs text-zinc-500 dark:text-zinc-400">
        Basis = (Perp − Spot) / Spot × 100. 한국주식(KRW)은 USD/KRW 환율로 환산 후 비교.
        Spot은 60초마다 폴링, Perp는 WS 실시간. 미장 마감 시간엔 Spot이 종가에 고정되어 베이시스가 크게 벌어질 수 있습니다.
      </p>
    </div>
  );
}

function Th({
  children,
  align = "left",
  onClick,
  active,
  desc,
}: {
  children: React.ReactNode;
  align?: "left" | "right";
  onClick?: () => void;
  active?: boolean;
  desc?: boolean;
}) {
  const cls =
    `px-3 py-2 ${align === "right" ? "text-right" : "text-left"} ` +
    (onClick ? "cursor-pointer select-none hover:text-zinc-700 dark:hover:text-zinc-200 " : "") +
    (active ? "text-zinc-900 dark:text-zinc-100" : "");
  return (
    <th className={cls} onClick={onClick}>
      {children}
      {active && <span className="ml-1">{desc ? "↓" : "↑"}</span>}
    </th>
  );
}

function Pill({ ok, label }: { ok: boolean; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span
        className={`inline-block h-1.5 w-1.5 rounded-full ${ok ? "bg-emerald-500" : "bg-zinc-400"}`}
      />
      {label}
    </span>
  );
}
