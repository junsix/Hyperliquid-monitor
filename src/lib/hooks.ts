"use client";

import { useEffect, useRef, useState } from "react";
import {
  acquireXyzClient,
  releaseXyzClient,
  type Mids,
  type AssetCtxMap,
} from "./hyperliquid";
import type { SpotResponse } from "./types";

/** Subscribe to Hyperliquid xyz dex perp prices via WS + funding ctx via REST. */
export function useHyperliquidXyz() {
  const [mids, setMids] = useState<Mids>({});
  const [ctx, setCtx] = useState<AssetCtxMap>({});

  useEffect(() => {
    const c = acquireXyzClient();
    setMids(c.getMids());
    setCtx(c.getCtx());
    const offMids = c.onMids(setMids);
    const offCtx = c.onCtx(setCtx);
    return () => {
      offMids();
      offCtx();
      releaseXyzClient();
    };
  }, []);

  return { mids, ctx };
}

export type SpotsState = {
  spots: Record<string, SpotResponse>;
  usdkrw: number | null;
  fetchedAt: string | null;
  loading: boolean;
  error: string | null;
};

/** Poll /api/spot for the given Hyperliquid symbols every `intervalMs`. */
export function useSpotPrices(symbols: string[], intervalMs = 60_000): SpotsState {
  const [state, setState] = useState<SpotsState>({
    spots: {},
    usdkrw: null,
    fetchedAt: null,
    loading: true,
    error: null,
  });
  const symbolsKey = symbols.join(",");
  const aliveRef = useRef(true);

  useEffect(() => {
    aliveRef.current = true;
    const fetchOnce = async () => {
      if (!symbolsKey) return;
      try {
        const r = await fetch(`/api/spot?symbols=${encodeURIComponent(symbolsKey)}`);
        const j = (await r.json()) as {
          spots: Record<string, SpotResponse>;
          usdkrw: number | null;
          fetchedAt: string;
        };
        if (!aliveRef.current) return;
        setState({
          spots: j.spots,
          usdkrw: j.usdkrw,
          fetchedAt: j.fetchedAt,
          loading: false,
          error: null,
        });
      } catch (e) {
        if (!aliveRef.current) return;
        setState((s) => ({
          ...s,
          loading: false,
          error: String(e instanceof Error ? e.message : e),
        }));
      }
    };
    void fetchOnce();
    const t = setInterval(fetchOnce, intervalMs);
    return () => {
      aliveRef.current = false;
      clearInterval(t);
    };
  }, [symbolsKey, intervalMs]);

  return state;
}
