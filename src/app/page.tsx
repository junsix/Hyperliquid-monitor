import { listSupported } from "@/lib/symbol-mapping";
import BasisTable from "./BasisTable";

export default function Home() {
  const supported = listSupported();
  return (
    <main className="min-h-screen bg-zinc-50 dark:bg-zinc-950">
      <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6 lg:px-8">
        <header className="mb-6 flex items-baseline justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-zinc-900 dark:text-zinc-50">
              Hyperliquid xyz · Basis Monitor
            </h1>
            <p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">
              Hyperliquid xyz HIP-3 perp 가격과 네이버 실제 시세 비교 · {supported.length}개 종목
            </p>
          </div>
        </header>
        <BasisTable supported={supported} />
      </div>
    </main>
  );
}
