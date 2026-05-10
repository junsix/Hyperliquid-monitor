import { NextResponse } from "next/server";

export const revalidate = 300;

const URL_TPL =
  "https://m.stock.naver.com/front-api/marketIndex/prices?category=exchange&reutersCode={CODE}&page=1&pageSize=10";

type Row = {
  localTradedAt: string;
  closePrice: string;
  fluctuationsRatio: string;
};

async function fetchRate(code: "FX_USDKRW") {
  const r = await fetch(URL_TPL.replace("{CODE}", code), {
    headers: { "User-Agent": "Mozilla/5.0" },
    next: { revalidate: 300 },
  });
  if (!r.ok) throw new Error(`naver fx ${r.status}`);
  const j = (await r.json()) as { result?: Row[] };
  const last = j.result?.[0];
  if (!last) throw new Error("empty fx result");
  return {
    code,
    rate: Number(last.closePrice.replace(/,/g, "")),
    changePct: Number(last.fluctuationsRatio),
    localTradedAt: last.localTradedAt,
  };
}

export async function GET() {
  try {
    const usdkrw = await fetchRate("FX_USDKRW");
    return NextResponse.json({
      USDKRW: usdkrw,
      fetchedAt: new Date().toISOString(),
    });
  } catch (e) {
    return NextResponse.json(
      { error: String(e instanceof Error ? e.message : e) },
      { status: 502 },
    );
  }
}
