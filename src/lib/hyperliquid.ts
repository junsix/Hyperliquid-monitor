/** Browser-side Hyperliquid WS client for the xyz HIP-3 dex. */

const WS_URL = "wss://api.hyperliquid.xyz/ws";

export type Mids = Record<string, number>;

export type AssetCtx = {
  markPx: number;
  oraclePx: number;
  midPx: number;
  funding: number;
  premium: number;
  openInterest: number;
  prevDayPx: number;
};

export type AssetCtxMap = Record<string, AssetCtx>;

type WsMessage =
  | { channel: "subscriptionResponse"; data: unknown }
  | { channel: "allMids"; data: { dex?: string; mids: Record<string, string> } };

type Listener<T> = (v: T) => void;

export class HyperliquidXyzClient {
  private ws: WebSocket | null = null;
  private latestMids: Mids = {};
  private latestCtx: AssetCtxMap = {};
  private midsListeners = new Set<Listener<Mids>>();
  private ctxListeners = new Set<Listener<AssetCtxMap>>();
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private ctxTimer: ReturnType<typeof setInterval> | null = null;
  private stopped = false;

  start() {
    this.stopped = false;
    this.connect();
    void this.refreshCtx();
    this.ctxTimer = setInterval(() => void this.refreshCtx(), 30_000);
  }

  stop() {
    this.stopped = true;
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.ctxTimer) clearInterval(this.ctxTimer);
    this.ws?.close();
    this.ws = null;
  }

  getMids(): Mids {
    return this.latestMids;
  }
  getCtx(): AssetCtxMap {
    return this.latestCtx;
  }

  onMids(cb: Listener<Mids>): () => void {
    this.midsListeners.add(cb);
    if (Object.keys(this.latestMids).length) cb(this.latestMids);
    return () => this.midsListeners.delete(cb);
  }

  onCtx(cb: Listener<AssetCtxMap>): () => void {
    this.ctxListeners.add(cb);
    if (Object.keys(this.latestCtx).length) cb(this.latestCtx);
    return () => this.ctxListeners.delete(cb);
  }

  private connect() {
    if (this.stopped) return;
    const ws = new WebSocket(WS_URL);
    this.ws = ws;
    ws.addEventListener("open", () => {
      this.reconnectAttempts = 0;
      ws.send(
        JSON.stringify({
          method: "subscribe",
          subscription: { type: "allMids", dex: "xyz" },
        }),
      );
    });
    ws.addEventListener("message", (ev) => {
      try {
        const m = JSON.parse(typeof ev.data === "string" ? ev.data : "") as WsMessage;
        if (m.channel === "allMids") {
          const next: Mids = { ...this.latestMids };
          for (const [k, v] of Object.entries(m.data.mids)) next[k] = Number(v);
          this.latestMids = next;
          for (const cb of this.midsListeners) cb(next);
        }
      } catch {}
    });
    ws.addEventListener("close", () => {
      if (this.stopped) return;
      const delay = Math.min(30_000, 500 * 2 ** this.reconnectAttempts);
      this.reconnectAttempts++;
      this.reconnectTimer = setTimeout(() => this.connect(), delay);
    });
    ws.addEventListener("error", () => ws.close());
  }

  private async refreshCtx() {
    try {
      const r = await fetch("https://api.hyperliquid.xyz/info", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ type: "metaAndAssetCtxs", dex: "xyz" }),
      });
      if (!r.ok) return;
      const [meta, ctxs] = (await r.json()) as [
        { universe: { name: string; isDelisted?: boolean }[] },
        Array<{
          markPx: string;
          oraclePx: string;
          midPx: string;
          funding: string;
          premium: string;
          openInterest: string;
          prevDayPx: string;
        }>,
      ];
      const next: AssetCtxMap = {};
      meta.universe.forEach((u, i) => {
        const c = ctxs[i];
        if (!c) return;
        next[u.name] = {
          markPx: Number(c.markPx),
          oraclePx: Number(c.oraclePx),
          midPx: Number(c.midPx),
          funding: Number(c.funding),
          premium: Number(c.premium),
          openInterest: Number(c.openInterest),
          prevDayPx: Number(c.prevDayPx),
        };
      });
      this.latestCtx = next;
      for (const cb of this.ctxListeners) cb(next);
    } catch {}
  }
}

let singleton: HyperliquidXyzClient | null = null;
let refCount = 0;

/** Reference-counted singleton client — multiple hooks share one connection. */
export function acquireXyzClient(): HyperliquidXyzClient {
  if (!singleton) singleton = new HyperliquidXyzClient();
  if (refCount === 0) singleton.start();
  refCount++;
  return singleton;
}

export function releaseXyzClient() {
  refCount--;
  if (refCount <= 0 && singleton) {
    singleton.stop();
    singleton = null;
    refCount = 0;
  }
}
