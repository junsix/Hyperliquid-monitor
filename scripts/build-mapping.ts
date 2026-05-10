/**
 * Probe Naver for every xyz dex perp and emit a mapping table.
 *
 * Output: src/lib/symbol-mapping.json
 *   { hlSymbol: "xyz:AAPL",
 *     spot: { source: "naver-foreign", code: "AAPL.O", currency: "USD" }
 *     | { source: "naver-domestic", code: "005930", currency: "KRW" }
 *     | { source: "manual", code: null, note: "..." }
 *   }
 *
 * Categorization heuristics + manual overrides for indices/commodities/FX.
 */
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

const HL_INFO = "https://api.hyperliquid.xyz/info";
const NAVER_FOREIGN = "https://api.stock.naver.com/stock";
const NAVER_DOMESTIC =
  "https://polling.finance.naver.com/api/realtime/domestic/stock";

type SpotMap =
  | {
      source: "naver-foreign";
      code: string;
      currency: "USD";
      name?: string;
      exchange?: string;
    }
  | {
      source: "naver-domestic";
      code: string;
      currency: "KRW";
      name?: string;
    }
  | {
      source: "unsupported";
      reason: string;
    };

// Manual overrides — symbols that are NOT regular tradable equities on Naver,
// or where the auto-probe will misfire. Currency is the perp's underlying.
const MANUAL: Record<string, SpotMap> = {
  "xyz:XYZ100": { source: "unsupported", reason: "synthetic basket" },
  "xyz:SP500": { source: "unsupported", reason: "index — Naver index endpoint differs" },
  "xyz:JP225": { source: "unsupported", reason: "index" },
  "xyz:KR200": { source: "unsupported", reason: "index (KOSPI200)" },
  "xyz:GOLD": { source: "unsupported", reason: "commodity" },
  "xyz:SILVER": { source: "unsupported", reason: "commodity" },
  "xyz:PLATINUM": { source: "unsupported", reason: "commodity" },
  "xyz:PALLADIUM": { source: "unsupported", reason: "commodity" },
  "xyz:COPPER": { source: "unsupported", reason: "commodity" },
  "xyz:ALUMINIUM": { source: "unsupported", reason: "commodity" },
  "xyz:BRENTOIL": { source: "unsupported", reason: "commodity" },
  "xyz:NATGAS": { source: "unsupported", reason: "commodity" },
  "xyz:CL": { source: "unsupported", reason: "WTI crude" },
  "xyz:CORN": { source: "unsupported", reason: "commodity" },
  "xyz:JPY": { source: "unsupported", reason: "FX" },
  "xyz:EUR": { source: "unsupported", reason: "FX" },
  "xyz:DXY": { source: "unsupported", reason: "FX index" },
  "xyz:SMSN": {
    source: "naver-domestic",
    code: "005930",
    currency: "KRW",
    name: "Samsung Electronics",
  },
  "xyz:HYUNDAI": {
    source: "naver-domestic",
    code: "005380",
    currency: "KRW",
    name: "Hyundai Motor",
  },
  "xyz:SKHX": {
    source: "naver-domestic",
    code: "000660",
    currency: "KRW",
    name: "SK Hynix",
  },
};

// Some symbols on xyz aren't ticker-equal to Naver's — explicit overrides.
const FOREIGN_CODE_OVERRIDE: Record<string, string> = {
  "xyz:BABA": "BABA.K",      // ADR
  "xyz:TSM": "TSM",          // NYSE ADR
  "xyz:BX": "BX",            // NYSE
  "xyz:GME": "GME",          // NYSE
};

async function fetchJson<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0", "Content-Type": "application/json" },
    ...init,
  });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return (await r.json()) as T;
}

async function probeNaverForeign(
  code: string,
): Promise<{ ok: true; name: string; exchange: string } | { ok: false }> {
  try {
    const d = (await fetchJson(`${NAVER_FOREIGN}/${encodeURIComponent(code)}/basic`)) as {
      stockName?: string;
      stockExchangeType?: { name?: string };
    };
    if (d.stockName) {
      return { ok: true, name: d.stockName, exchange: d.stockExchangeType?.name ?? "" };
    }
  } catch {}
  return { ok: false };
}

async function main() {
  // 1. Get xyz universe
  const meta = (await fetchJson<{ universe: { name: string; isDelisted?: boolean }[] }>(
    HL_INFO,
    { method: "POST", body: JSON.stringify({ type: "meta", dex: "xyz" }) },
  ));
  const symbols = meta.universe
    .filter((u) => !u.isDelisted)
    .map((u) => u.name);
  console.log(`xyz universe: ${symbols.length} active perps`);

  const result: Record<string, SpotMap> = {};

  for (const sym of symbols) {
    if (MANUAL[sym]) {
      result[sym] = MANUAL[sym];
      continue;
    }

    const baseTicker = sym.replace(/^xyz:/, "");
    const override = FOREIGN_CODE_OVERRIDE[sym];

    // Probe order: explicit override -> .O (NASDAQ) -> no suffix (NYSE) -> .K (NYSE/ADR)
    const candidates = override
      ? [override]
      : [`${baseTicker}.O`, baseTicker, `${baseTicker}.K`];

    let mapped: SpotMap | null = null;
    for (const code of candidates) {
      const r = await probeNaverForeign(code);
      if (r.ok) {
        mapped = {
          source: "naver-foreign",
          code,
          currency: "USD",
          name: r.name,
          exchange: r.exchange,
        };
        break;
      }
    }

    result[sym] = mapped ?? { source: "unsupported", reason: "not found on Naver" };
    process.stdout.write(".");
  }
  console.log();

  const out = "src/lib/symbol-mapping.json";
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, JSON.stringify(result, null, 2));

  // Summary
  const buckets = { foreign: 0, domestic: 0, unsupported: 0 };
  const unsupported: string[] = [];
  for (const [sym, m] of Object.entries(result)) {
    if (m.source === "naver-foreign") buckets.foreign++;
    else if (m.source === "naver-domestic") buckets.domestic++;
    else {
      buckets.unsupported++;
      unsupported.push(`  ${sym}: ${m.reason}`);
    }
  }
  console.log("\nSummary:", buckets);
  console.log("\nUnsupported:");
  console.log(unsupported.join("\n"));
  console.log(`\nWrote ${out}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
