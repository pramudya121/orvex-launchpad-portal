import { useQuery } from "@tanstack/react-query";
import { formatUnits, type Address } from "viem";
import { Button } from "@/components/ui/button";
import type { TokenView, TradeView } from "@/lib/launchpad.functions";
import { fmtNum, fmtUsd } from "@/lib/tokens";
import { tradeBalanceQuery } from "@/lib/web3/trade-balances";
import { cn } from "@/lib/utils";
import { useWallet } from "../wallet";

export function PositionCard({ t, trades }: { t: TokenView; trades: TradeView[] }) {
  const { address, open } = useWallet();
  const query = useQuery(tradeBalanceQuery(address, t.address as Address));

  if (!address)
    return (
      <section className="glass rounded-2xl p-5">
        <h2 className="font-semibold">Your position</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Connect your wallet to see your holdings of ${t.symbol}.
        </p>
        <Button variant="secondary" className="mt-3 w-full" onClick={open}>
          Connect wallet
        </Button>
      </section>
    );

  const balance =
    query.data === undefined || query.isError ? null : Number(formatUnits(query.data, 18));
  const mine = trades.filter((x) => x.trader.toLowerCase() === address.toLowerCase());
  const total = (side: TradeView["side"]) =>
    mine.filter((x) => x.side === side).reduce((sum, x) => sum + x.baseAmount, 0);
  const bought = total("buy");
  const sold = total("sell");
  const pnl = balance === null || !mine.length ? null : sold + balance * t.price - bought;

  const rows: [string, string, string | undefined][] = [
    ["Value", balance === null ? "—" : fmtUsd(balance * t.priceUsd), undefined],
    [
      "Share of supply",
      balance === null ? "—" : `${((balance / t.reserves.totalSupply) * 100).toFixed(3)}%`,
      undefined,
    ],
    ["Bought", `${bought.toFixed(4)} zkLTC`, undefined],
    ["Sold", `${sold.toFixed(4)} zkLTC`, undefined],
    [
      "Est. PnL",
      pnl === null ? "—" : `${pnl >= 0 ? "+" : ""}${pnl.toFixed(4)} zkLTC`,
      pnl === null || pnl === 0 ? undefined : pnl > 0 ? "text-success" : "text-danger",
    ],
  ];

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="font-semibold">Your position</h2>
      <div className="mt-2 break-all font-mono text-2xl font-bold">
        {query.isPending ? "Loading…" : balance === null ? "Unavailable" : fmtNum(balance)}
        <span className="ml-1.5 text-sm text-muted-foreground">{t.symbol}</span>
      </div>
      <dl className="mt-3 space-y-1.5 text-sm">
        {rows.map(([label, value, tone]) => (
          <div key={label} className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className={cn("font-mono", tone)}>{value}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 text-[11px] text-muted-foreground">
        Estimate from indexed curve trades; excludes transfers, DEX trades and gas.
      </p>
    </section>
  );
}
