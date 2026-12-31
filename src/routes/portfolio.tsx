import type { ReactNode } from "react";
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  ArrowDownRight,
  ArrowUpRight,
  Coins,
  ExternalLink,
  History,
  PieChart,
  RefreshCw,
  Rocket,
  Sparkles,
  TrendingDown,
  TrendingUp,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { useWallet } from "@/components/orvex/wallet";
import { explorerAddress, explorerTx } from "@/lib/web3/chain";
import { fmtUsd, fmtNum, fmtAge, short } from "@/lib/tokens";
import { portfolioQuery } from "@/lib/queries";
import { TokenLogo } from "@/components/orvex/TokenLogo";
import { TokenCard } from "@/components/orvex/TokenCard";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";

const ALLOC = [
  "bg-primary",
  "bg-success",
  "bg-warning",
  "bg-primary-glow",
  "bg-danger",
  "bg-accent",
];

export const Route = createFileRoute("/portfolio")({
  head: () => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      { title: "Portfolio — ForgePad" },
      {
        name: "description",
        content: "Track your memecoin holdings, launches and trade history on ForgePad.",
      },
      { property: "og:title", content: "Portfolio — ForgePad" },
      { property: "og:description", content: "Track your memecoin holdings on ForgePad." },
    ],
  }),
  component: Portfolio,
});

function signedUsd(x: number) {
  return `${x >= 0 ? "+" : "−"}${fmtUsd(Math.abs(x))}`;
}

function Portfolio() {
  const { address, open } = useWallet();
  const { data, isLoading, isError, isFetching, refetch } = useQuery({
    ...portfolioQuery(address ?? "0x0000000000000000000000000000000000000000"),
    enabled: !!address,
  });

  if (!address) {
    return (
      <div className="relative mx-auto max-w-3xl overflow-hidden rounded-3xl border border-border bg-card p-8 md:p-12">
        <div className="pointer-events-none absolute -right-24 -top-24 size-72 rounded-full bg-primary/25 blur-3xl" />
        <div className="relative">
          <div className="grid size-14 place-items-center rounded-2xl bg-gradient-primary shadow-glow">
            <Wallet className="size-6 text-primary-foreground" />
          </div>
          <h1 className="mt-6 text-3xl font-extrabold md:text-4xl">Your portfolio</h1>
          <p className="mt-2 max-w-md text-sm text-muted-foreground">
            Connect a wallet to see your holdings, launches and curve activity in one place.
          </p>
          <Button onClick={open} className="mt-6 h-11 bg-gradient-primary px-6 shadow-glow">
            Connect wallet
          </Button>
        </div>
        <div className="relative mt-10 grid gap-3 sm:grid-cols-3">
          {[
            {
              icon: Coins,
              title: "Live holdings",
              text: "Balances are read directly from the chain.",
            },
            {
              icon: TrendingUp,
              title: "Unrealized PnL",
              text: "Current value compared with your net spend.",
            },
            {
              icon: History,
              title: "Trade history",
              text: "Every curve buy and sell from your wallet.",
            },
          ].map((f) => (
            <div key={f.title} className="rounded-2xl border border-border bg-surface/50 p-4">
              <f.icon className="size-4 text-primary-glow" />
              <p className="mt-3 text-sm font-semibold">{f.title}</p>
              <p className="mt-1 text-xs text-muted-foreground">{f.text}</p>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (isError)
    return (
      <div
        role="alert"
        className="mx-auto max-w-xl rounded-2xl border border-danger/40 bg-card p-10 text-center"
      >
        <h1 className="text-xl font-bold">Portfolio unavailable</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Balances could not be read from the network.
        </p>
        <Button className="mt-5" onClick={() => refetch()}>
          Retry
        </Button>
      </div>
    );

  if (isLoading || !data)
    return (
      <div className="space-y-6" aria-label="Loading portfolio">
        <div className="h-40 animate-pulse rounded-3xl border border-border bg-card" />
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="h-24 animate-pulse rounded-2xl border border-border bg-card" />
          ))}
        </div>
      </div>
    );

  const holdings = [...data.holdings].sort((a, b) => b.valueUsd - a.valueUsd);
  const total = holdings.reduce((s, h) => s + h.valueUsd, 0);
  const cost = holdings.reduce((s, h) => s + h.costUsd, 0);
  const pnl = total - cost;
  const pnlPct = cost > 0 ? (pnl / cost) * 100 : null;
  const pnlUp = pnl >= 0;
  const pctOf = (v: number) => (total ? (v / total) * 100 : 0);

  const stats: { label: string; value: string; icon: LucideIcon; tone: string; bg: string }[] = [
    {
      label: "Net spend",
      value: fmtUsd(cost),
      icon: Coins,
      tone: "text-primary-glow",
      bg: "bg-primary/15",
    },
    {
      label: "Unrealized PnL",
      value: signedUsd(pnl),
      icon: pnlUp ? TrendingUp : TrendingDown,
      tone: pnlUp ? "text-success" : "text-danger",
      bg: pnlUp ? "bg-success/15" : "bg-danger/15",
    },
    {
      label: "Assets held",
      value: String(holdings.length),
      icon: PieChart,
      tone: "text-primary-glow",
      bg: "bg-primary/15",
    },
    {
      label: "Your launches",
      value: String(data.created.length),
      icon: Rocket,
      tone: "text-warning",
      bg: "bg-warning/15",
    },
  ];

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-3xl border border-border bg-card p-6 md:p-8">
        <div className="pointer-events-none absolute -right-20 -top-24 size-80 rounded-full bg-primary/20 blur-3xl" />
        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div>
            <p className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
              <Sparkles className="size-3.5 text-primary-glow" />
              Portfolio value
            </p>
            <p className="mt-2 font-mono text-4xl font-black tracking-tight md:text-5xl">
              {fmtUsd(total)}
            </p>
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 font-mono text-xs font-semibold ${
                  pnlUp ? "bg-success/15 text-success" : "bg-danger/15 text-danger"
                }`}
              >
                {pnlUp ? (
                  <ArrowUpRight className="size-3.5" />
                ) : (
                  <ArrowDownRight className="size-3.5" />
                )}
                {signedUsd(pnl)}
                {pnlPct !== null && ` (${pnlPct.toFixed(2)}%)`}
              </span>
              <span className="text-xs text-muted-foreground">vs. net spend</span>
            </div>
          </div>
          <div className="flex flex-col items-end gap-3">
            <Button variant="outline" size="sm" disabled={isFetching} onClick={() => refetch()}>
              <RefreshCw className={isFetching ? "animate-spin" : ""} /> Refresh
            </Button>
            <a
              href={explorerAddress(address)}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface/60 px-3 py-1.5 font-mono text-xs text-muted-foreground transition-colors hover:text-foreground"
            >
              {short(address)}
              <ExternalLink className="size-3" />
            </a>
          </div>
        </div>
        {total > 0 && (
          <div className="relative mt-8">
            <div className="flex h-3 overflow-hidden rounded-full bg-surface">
              {holdings.map((h, i) => (
                <div
                  key={h.token.id}
                  title={h.token.symbol}
                  className={ALLOC[i % ALLOC.length]}
                  style={{ width: `${pctOf(h.valueUsd)}%` }}
                />
              ))}
            </div>
            <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
              {holdings.slice(0, 6).map((h, i) => (
                <div
                  key={h.token.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-border bg-surface/40 px-3 py-2"
                >
                  <span className="flex min-w-0 items-center gap-2 text-sm font-medium">
                    <span className={`size-2 shrink-0 rounded-full ${ALLOC[i % ALLOC.length]}`} />
                    <span className="truncate">{h.token.symbol}</span>
                  </span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {pctOf(h.valueUsd).toFixed(1)}%
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>

      {data.partial && (
        <p
          role="status"
          className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger"
        >
          This wallet exceeds the current history limit. Totals may be incomplete.
        </p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map((s) => (
          <div
            key={s.label}
            className="rounded-2xl border border-border bg-card/70 p-4 transition-colors hover:border-primary/40"
          >
            <div className={`grid size-8 place-items-center rounded-lg ${s.bg}`}>
              <s.icon className={`size-4 ${s.tone}`} />
            </div>
            <p className="mt-3 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
              {s.label}
            </p>
            <p
              className={`mt-1 font-mono text-xl font-bold ${s.label === "Unrealized PnL" ? s.tone : ""}`}
            >
              {s.value}
            </p>
          </div>
        ))}
      </div>
      <p className="text-[10px] text-muted-foreground">
        *Not an accounting PNL calculation. Transfers, DEX trades and gas costs are excluded. USD
        reference: $85 per zkLTC.
      </p>

      <Tabs defaultValue="holdings">
        <TabsList className="max-w-full">
          <TabsTrigger value="holdings">Holdings ({holdings.length})</TabsTrigger>
          <TabsTrigger value="launches">Launches ({data.created.length})</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
        </TabsList>

        <TabsContent value="holdings" className="mt-5">
          {holdings.length ? (
            <div className="overflow-x-auto rounded-2xl border border-border bg-card/70">
              <table className="w-full min-w-[640px] text-sm">
                <thead className="bg-surface/40 text-left text-xs text-muted-foreground">
                  <tr>
                    {["Token", "Balance", "Value", "Allocation", "PnL", ""].map((h) => (
                      <th key={h} className="px-4 py-3 font-medium">
                        {h}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {holdings.map(({ token: t, balance, valueUsd, costUsd }) => {
                    const rowPnl = valueUsd - costUsd;
                    const rowPct = costUsd > 0 ? (rowPnl / costUsd) * 100 : null;
                    return (
                      <tr key={t.id} className="transition-colors hover:bg-surface/50">
                        <td className="px-4 py-3">
                          <Link
                            to="/token/$symbol"
                            params={{ symbol: t.symbol }}
                            className="flex items-center gap-3 font-semibold hover:text-primary-glow"
                          >
                            <TokenLogo symbol={t.symbol} url={t.logoUrl} size={32} />
                            {t.symbol}
                          </Link>
                        </td>
                        <td className="px-4 py-3 font-mono">{fmtNum(balance)}</td>
                        <td className="px-4 py-3 font-mono">{fmtUsd(valueUsd)}</td>
                        <td className="w-40 px-4 py-3">
                          <div className="h-1.5 overflow-hidden rounded-full bg-surface">
                            <div
                              className="h-full rounded-full bg-gradient-primary"
                              style={{ width: `${pctOf(valueUsd)}%` }}
                            />
                          </div>
                          <span className="font-mono text-[10px] text-muted-foreground">
                            {pctOf(valueUsd).toFixed(1)}%
                          </span>
                        </td>
                        <td className="px-4 py-3">
                          <span
                            className={`block font-mono ${rowPnl >= 0 ? "text-success" : "text-danger"}`}
                          >
                            {signedUsd(rowPnl)}
                          </span>
                          {rowPct !== null && (
                            <span
                              className={`font-mono text-[10px] ${rowPnl >= 0 ? "text-success" : "text-danger"}`}
                            >
                              {rowPct.toFixed(2)}%
                            </span>
                          )}
                        </td>
                        <td className="px-4 py-3 text-right">
                          <Button asChild size="sm" variant="secondary">
                            <Link to="/token/$symbol" params={{ symbol: t.symbol }}>
                              Trade
                            </Link>
                          </Button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState
              icon={Coins}
              title="No holdings yet"
              text="Tokens you buy will appear here."
            >
              <Button asChild className="bg-gradient-primary">
                <Link to="/explore">Find a token</Link>
              </Button>
            </EmptyState>
          )}
        </TabsContent>

        <TabsContent value="launches" className="mt-5">
          {data.created.length ? (
            <div className="token-grid">
              {data.created.map((t) => (
                <TokenCard key={t.id} t={t} />
              ))}
            </div>
          ) : (
            <EmptyState
              icon={Rocket}
              title="No tokens created yet"
              text="Launch your first memecoin on the curve."
            >
              <Button asChild className="bg-gradient-primary">
                <Link to="/create">Create token</Link>
              </Button>
            </EmptyState>
          )}
        </TabsContent>

        <TabsContent value="activity" className="mt-5">
          {data.history.length === 0 ? (
            <EmptyState
              icon={History}
              title="No curve trades yet"
              text="Buys and sells from this wallet will show up here."
            />
          ) : (
            <div className="overflow-hidden rounded-2xl border border-border bg-card/70">
              <div className="hidden grid-cols-[88px_1fr_1fr_1fr_auto] gap-4 border-b border-border bg-surface/40 px-4 py-3 text-xs text-muted-foreground sm:grid">
                <span>Side</span>
                <span>Token</span>
                <span>Amount</span>
                <span>Value</span>
                <span className="text-right">Time</span>
              </div>
              <div className="divide-y divide-border">
                {data.history.map((h) => (
                  <div
                    key={h.id}
                    className="grid grid-cols-2 items-center gap-3 px-4 py-4 text-sm sm:grid-cols-[88px_1fr_1fr_1fr_auto] sm:gap-4"
                  >
                    <span>
                      <span
                        className={`inline-flex w-16 justify-center rounded-md px-2 py-0.5 text-[10px] font-bold ${
                          h.side === "buy"
                            ? "bg-success/15 text-success"
                            : "bg-danger/15 text-danger"
                        }`}
                      >
                        {h.side.toUpperCase()}
                      </span>
                    </span>
                    <Link
                      to="/token/$symbol"
                      params={{ symbol: h.symbol }}
                      className="font-semibold hover:text-primary-glow"
                    >
                      {h.symbol}
                    </Link>
                    <span className="font-mono">{fmtNum(h.tokenAmount)}</span>
                    <span className="font-mono">{h.baseAmount.toFixed(4)} zkLTC</span>
                    <span className="text-right text-xs text-muted-foreground sm:text-sm">
                      {h.txHash ? (
                        <a
                          href={explorerTx(h.txHash)}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 hover:text-foreground"
                        >
                          {fmtAge(h.createdAt)}
                          <ExternalLink className="size-3" />
                        </a>
                      ) : (
                        fmtAge(h.createdAt)
                      )}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}

function EmptyState({
  icon: Icon,
  title,
  text,
  children,
}: {
  icon: LucideIcon;
  title: string;
  text: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center rounded-2xl border border-dashed border-border bg-card/40 px-6 py-14 text-center">
      <div className="grid size-12 place-items-center rounded-full bg-primary/15">
        <Icon className="size-5 text-primary-glow" />
      </div>
      <p className="mt-4 font-semibold">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{text}</p>
      {children && <div className="mt-5">{children}</div>}
    </div>
  );
}
