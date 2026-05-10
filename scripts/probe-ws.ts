import WebSocket from "ws";

// Probe Hyperliquid WS to verify xyz HIP-3 dex perp prices stream.
// Try: allMids without dex, allMids with dex="xyz", bbo per-coin.

const URL = "wss://api.hyperliquid.xyz/ws";

type Msg = { channel: string; data: unknown };

function open(label: string, onOpen: (ws: WebSocket) => void, durationMs = 8000) {
  return new Promise<void>((resolve) => {
    const ws = new WebSocket(URL);
    const seen = new Map<string, number>();
    const sample: unknown[] = [];

    ws.on("open", () => {
      console.log(`[${label}] open`);
      onOpen(ws);
    });
    ws.on("message", (buf) => {
      const m = JSON.parse(buf.toString()) as Msg;
      seen.set(m.channel, (seen.get(m.channel) ?? 0) + 1);
      if (sample.length < 2) sample.push(m);
    });
    ws.on("error", (e) => console.log(`[${label}] error`, e.message));
    ws.on("close", () => console.log(`[${label}] closed`));

    setTimeout(() => {
      console.log(`[${label}] channels seen:`, Object.fromEntries(seen));
      console.log(`[${label}] sample[0]:`, JSON.stringify(sample[0]).slice(0, 600));
      if (sample[1]) console.log(`[${label}] sample[1]:`, JSON.stringify(sample[1]).slice(0, 600));
      ws.close();
      setTimeout(resolve, 200);
    }, durationMs);
  });
}

(async () => {
  // 1. allMids no dex (default = main perp universe)
  await open("allMids/default", (ws) => {
    ws.send(JSON.stringify({ method: "subscribe", subscription: { type: "allMids" } }));
  });

  // 2. allMids with dex="xyz"
  await open("allMids/xyz", (ws) => {
    ws.send(
      JSON.stringify({ method: "subscribe", subscription: { type: "allMids", dex: "xyz" } }),
    );
  });

  // 3. bbo for xyz:AAPL
  await open("bbo/xyz:AAPL", (ws) => {
    ws.send(
      JSON.stringify({ method: "subscribe", subscription: { type: "bbo", coin: "xyz:AAPL" } }),
    );
  });

  // 4. activeAssetCtx for xyz:AAPL — gives mark, oracle, funding
  await open("activeAssetCtx/xyz:AAPL", (ws) => {
    ws.send(
      JSON.stringify({
        method: "subscribe",
        subscription: { type: "activeAssetCtx", coin: "xyz:AAPL" },
      }),
    );
  });
})();
