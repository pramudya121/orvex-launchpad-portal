import { useMemo } from "react";
import { fmtUsd } from "@/lib/tokens";
import { CURVE } from "@/lib/curve";
import type { TokenView, TradeView } from "@/lib/launchpad.functions";
import { cn } from "@/lib/utils";

const WINDOWS = [
  ["30M", 30 * 60_000],
  ["1H", 3_600_000],
  ["4H", 4 * 3_600_000],
  ["24H", 86_400_000],
] as const;

/** Price change vs the last trade at or before the window start (else first trade inside it). */
function windowChangePct(trades: TradeView[], now: number, ms: number, current: number) {
  const sorted = [...trades].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt));
  if (!sorted.some((t) => +new Date(t.createdAt) > now - ms)) return 0;
  let base: number | null = null;
  for (const t of sorted) {
    if (+new Date(t.createdAt) <= now - ms) base = t.price;
    else {
      if (base === null) base = t.price;
      break;
    }
  }
  if (base === null || base <= 0) return 0;
  return (current / base - 1) * 100;
}

function SplitBar({
  left,
  right,
  leftLabel,
  rightLabel,
}: {
  left: number;
  right: number;
  leftLabel: string;
  rightLabel: string;
}) {
  const total = left + right;
  const pct = total > 0 ? (left / total) * 100 : 50;
  return (
    <div>
      <div className="flex h-1.5 overflow-hidden rounded-full bg-danger/70">
        <div className="h-full bg-success" style={{ width: `${pct}%` }} />
      </div>
      <div className="mt-1 flex justify-between font-mono text-[10px]">
        <span className="text-success">{leftLabel}</span>
        <span className="text-danger">{rightLabel}</span>
      </div>
    </div>
  );
}

export function TokenInfoPanel({ t, trades }: { t: TokenView; trades: TradeView[] }) {
  const now = Date.now();
  const stats = useMemo(() => {
    const day = trades.filter((x) => +new Date(x.createdAt) >= now - 86_400_000);
    const buys = day.filter((x) => x.side === "buy");
    const sells = day.filter((x) => x.side === "sell");
    const buyVol = buys.reduce((s, x) => s + x.baseAmount, 0);
    const sellVol = sells.reduce((s, x) => s + x.baseAmount, 0);
    const makers = new Set(day.map((x) => x.trader.toLowerCase())).size;
    const buyers = new Set(buys.map((x) => x.trader.toLowerCase())).size;
    const sellers = new Set(sells.map((x) => x.trader.toLowerCase())).size;
    return {
      buys: buys.length,
      sells: sells.length,
      buyVol: buyVol * CURVE.baseUsd,
      sellVol: sellVol * CURVE.baseUsd,
      makers,
      buyers,
      sellers,
      changes: WINDOWS.map(
        ([label, ms]) => [label, windowChangePct(trades, now, ms, t.price)] as const,
      ),
    };
  }, [trades, now, t.price]);

  return (
    <div className="glass rounded-2xl p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="font-semibold">Market activity</h2>
        <span className="text-xs text-muted-foreground">Last 24h</span>
      </div>

      <div className="grid grid-cols-4 gap-2">
        {stats.changes.map(([label, v]) => (
          <div key={label} className="rounded-lg bg-surface/60 p-2 text-center">
            <div className="text-[9px] font-semibold text-muted-foreground">{label}</div>
            <div
              className={cn(
                "mt-0.5 font-mono text-[11px] font-bold",
                v > 0 ? "text-success" : v < 0 ? "text-danger" : "text-muted-foreground",
              )}
            >
              {v >= 0 ? "+" : ""}
              {v.toFixed(2)}%
            </div>
          </div>
        ))}
      </div>

      <div className="mt-4 space-y-4 text-sm">
        <div>
          <div className="mb-1.5 flex justify-between">
            <span className="text-xs text-muted-foreground">
              TXNS{" "}
              <span className="font-mono font-bold text-foreground">
                {stats.buys + stats.sells}
              </span>
            </span>
          </div>
          <SplitBar
            left={stats.buys}
            right={stats.sells}
            leftLabel={`${stats.buys} buys`}
            rightLabel={`${stats.sells} sells`}
          />
        </div>
        <div>
          <div className="mb-1.5 flex justify-between">
            <span className="text-xs text-muted-foreground">
              VOLUME{" "}
              <span className="font-mono font-bold text-foreground">
                {fmtUsd(stats.buyVol + stats.sellVol)}
              </span>
            </span>
          </div>
          <SplitBar
            left={stats.buyVol}
            right={stats.sellVol}
            leftLabel={fmtUsd(stats.buyVol)}
            rightLabel={fmtUsd(stats.sellVol)}
          />
        </div>
        <div>
          <div className="mb-1.5 flex justify-between">
            <span className="text-xs text-muted-foreground">
              MAKERS <span className="font-mono font-bold text-foreground">{stats.makers}</span>
            </span>
          </div>
          <SplitBar
            left={stats.buyers}
            right={stats.sellers}
            leftLabel={`${stats.buyers} buyers`}
            rightLabel={`${stats.sellers} sellers`}
          />
        </div>
      </div>
    </div>
  );
}
