import { normalizeSocial } from "@/lib/social-links";
import { createFileRoute, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState, useRef, type ReactNode } from "react";
import { createSubmissionLock } from "@/lib/submission-lock";
import { Copy, ExternalLink, Share2, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { fmtUsd, fmtNum, fmtAge, short } from "@/lib/tokens";
import { tokenQuery } from "@/lib/queries";
import { indexTx, type TokenView } from "@/lib/launchpad.functions";
import { formatUnits, type Address } from "viem";
import { tradeBalanceQuery, sellBalancePreset, tradeBalanceError } from "@/lib/web3/trade-balances";
import { antiBotCheck, buyOnchain, sellOnchain, walletError } from "@/lib/web3/actions";
import { explorerTx, explorerAddress } from "@/lib/web3/chain";
import { CURVE, quoteBuy, quoteSell } from "@/lib/curve";
import { supabase } from "@/integrations/supabase/client";
import { TokenLogo } from "@/components/orvex/TokenLogo";
import { Change } from "@/components/orvex/Change";
import { PriceChart } from "@/components/orvex/PriceChart";
import { TokenInfoPanel } from "@/components/orvex/TokenInfoPanel";
import { useWallet } from "@/components/orvex/wallet";
import { FavoriteButton } from "@/components/orvex/Watchlist";
import { MarketError, MarketNotFound } from "@/components/orvex/RouteFeedback";
import { Link } from "@tanstack/react-router";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/token/$symbol")({
  validateSearch: (s: Record<string, unknown>): { side?: "buy" | "sell" } => ({
    side: s["side"] === "sell" ? ("sell" as const) : ("buy" as const),
  }),
  errorComponent: MarketError,
  notFoundComponent: MarketNotFound,
  loader: async ({ context, params }) => {
    const d = await context.queryClient.ensureQueryData(tokenQuery(params.symbol));
    if (!d) throw notFound();
    return { name: d.token.name, symbol: d.token.symbol };
  },
  head: ({ loaderData }) => ({
    meta: [
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
      {
        title: loaderData
          ? `${loaderData.name} ($${loaderData.symbol}) — ForgePad`
          : "Token — ForgePad",
      },
      {
        name: "description",
        content: loaderData
          ? `Live bonding-curve chart and trading for ${loaderData.name} on LitVM.`
          : "Token on ForgePad",
      },
      {
        property: "og:title",
        content: loaderData ? `${loaderData.name} on ForgePad` : "Token — ForgePad",
      },
      {
        property: "og:description",
        content: "Live chart, curve progress and trading on ForgePad.",
      },
    ],
  }),
  component: TokenPage,
});

function TokenPage() {
  const { symbol } = Route.useParams();
  const { data } = useSuspenseQuery(tokenQuery(symbol));
  const qc = useQueryClient();
  if (!data) throw notFound();
  const t = data.token;
  const trades = data.trades;

  // Realtime: refresh on every new trade for this token.
  useEffect(() => {
    const ch = supabase
      .channel(`trades-${t.id}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "token_trades", filter: `token_id=eq.${t.id}` },
        () => {
          qc.invalidateQueries({ queryKey: tokenQuery(symbol).queryKey });
        },
      )
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [t.id, symbol, qc]);

  const holders = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of trades)
      m.set(x.trader, (m.get(x.trader) ?? 0) + (x.side === "buy" ? 1 : -1) * x.tokenAmount);
    return [...m.entries()]
      .filter(([, v]) => v > 1e-6)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [trades]);

  const change = t.change24h;
  const links = {
    website: normalizeSocial("website", t.website ?? "") || null,
    twitter: normalizeSocial("twitter", t.twitter ?? "") || null,
    telegram: normalizeSocial("telegram", t.telegram ?? "") || null,
  };
  const stats: [string, string, string][] = [
    ["Market cap", fmtUsd(t.marketCapUsd), ""],
    [
      "24h",
      `${change >= 0 ? "+" : ""}${change.toFixed(2)}%`,
      change > 0 ? "text-success" : change < 0 ? "text-danger" : "",
    ],
    ["Volume 24h", fmtUsd(t.volume24hUsd), ""],
    ["Trades 24h", String(t.trades24h), ""],
    ["Raised", `${t.realBase.toFixed(3)} zkLTC`, ""],
    ["Holders", String(t.holders), ""],
    ["Age", fmtAge(t.createdAt), ""],
  ];

  return (
    <div className="space-y-6">
      <section className="relative overflow-hidden rounded-2xl border border-border bg-card p-5 sm:p-6">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-32 size-80 rounded-full bg-primary/20 blur-3xl"
        />
        <div className="relative flex flex-col gap-5 md:flex-row md:items-center md:justify-between">
          <div className="flex min-w-0 items-center gap-4">
            <div className="shrink-0 rounded-full bg-gradient-primary p-[3px] shadow-glow">
              <TokenLogo symbol={t.symbol} url={t.logoUrl} size={68} />
            </div>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="truncate text-2xl font-bold sm:text-3xl">{t.name}</h1>
                <span
                  className={cn(
                    "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                    t.graduated ? "bg-success/15 text-success" : "bg-primary/15 text-primary-glow",
                  )}
                >
                  {t.graduated ? "Graduated" : "Bonding curve"}
                </span>
              </div>
              <div className="mt-1 font-mono text-sm text-primary-glow">${t.symbol}</div>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(t.address);
                    toast("Contract copied");
                  }}
                  className="flex items-center gap-1.5 rounded-md bg-surface px-2.5 py-1 font-mono text-xs text-muted-foreground transition hover:text-foreground"
                >
                  {short(t.address)} <Copy className="size-3" />
                </button>
                <LinkChip href={explorerAddress(t.address)}>Explorer</LinkChip>
                {links.website && <LinkChip href={links.website}>Website</LinkChip>}
                {links.twitter && <LinkChip href={links.twitter}>X</LinkChip>}
                {links.telegram && <LinkChip href={links.telegram}>Telegram</LinkChip>}
              </div>
            </div>
          </div>
          <div className="flex items-center justify-between gap-4 md:block md:text-right">
            <div>
              <div className="font-mono text-3xl font-bold">{fmtUsd(t.priceUsd)}</div>
              <div className="mt-1 font-mono text-xs text-muted-foreground">
                {t.price > 0 ? t.price.toPrecision(4) : "0"} zkLTC
              </div>
            </div>
            <div className="flex gap-2 md:mt-3 md:justify-end">
              <FavoriteButton id={t.id} />
              <Button
                variant="secondary"
                size="icon"
                aria-label="Share"
                onClick={() => {
                  navigator.clipboard.writeText(location.href);
                  toast("Link copied");
                }}
              >
                <Share2 />
              </Button>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border border-border bg-border sm:grid-cols-4 lg:grid-cols-7">
        {stats.map(([k, v, tone]) => (
          <div key={k} className="bg-card p-4 last:col-span-2 sm:last:col-span-1">
            <div className="text-[11px] uppercase tracking-wider text-muted-foreground">{k}</div>
            <div className={cn("mt-1 truncate font-mono text-base font-semibold", tone)}>{v}</div>
          </div>
        ))}
      </div>

      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="min-w-0 space-y-6">
          <PriceChart trades={trades} token={t} />
          <Tabs defaultValue="trades">
            <TabsList>
              <TabsTrigger value="trades">Trades</TabsTrigger>
              <TabsTrigger value="holders">Holders</TabsTrigger>
              <TabsTrigger value="info">Info</TabsTrigger>
            </TabsList>
            <TabsContent value="trades" className="glass overflow-hidden rounded-2xl">
              {trades.length === 0 ? (
                <div className="p-8 text-center text-sm text-muted-foreground">No trades yet.</div>
              ) : (
                <>
                  <div className="grid grid-cols-5 border-b border-border px-4 py-2 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
                    <span>Side</span>
                    <span>zkLTC</span>
                    <span>{t.symbol}</span>
                    <span>Trader</span>
                    <span className="text-right">Age</span>
                  </div>
                  <div className="max-h-96 divide-y divide-border overflow-y-auto text-sm">
                    {trades.slice(0, 50).map((x) => (
                      <div
                        key={x.id}
                        className="grid grid-cols-5 items-center px-4 py-2.5 font-mono text-xs animate-in fade-in"
                      >
                        <span
                          className={cn(
                            "w-fit rounded px-1.5 py-0.5 font-semibold",
                            x.side === "buy"
                              ? "bg-success/15 text-success"
                              : "bg-danger/15 text-danger",
                          )}
                        >
                          {x.side.toUpperCase()}
                        </span>
                        <span>{x.baseAmount.toFixed(4)}</span>
                        <span>{fmtNum(x.tokenAmount)}</span>
                        <a
                          href={explorerAddress(x.trader)}
                          target="_blank"
                          rel="noreferrer"
                          className="text-muted-foreground transition hover:text-foreground"
                        >
                          {short(x.trader)}
                        </a>
                        <span className="text-right text-muted-foreground">
                          {fmtAge(x.createdAt)}
                        </span>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </TabsContent>
            <TabsContent value="holders" className="glass space-y-3 rounded-2xl p-4">
              <Holder
                label="Bonding curve"
                pct={
                  ((t.reserves.totalSupply - t.reserves.tokensSold) / t.reserves.totalSupply) * 100
                }
              />
              {holders.map(([a, v]) => (
                <Holder
                  key={a}
                  label={short(a) + (a === t.creator ? " (dev)" : "")}
                  pct={(v / t.reserves.totalSupply) * 100}
                />
              ))}
            </TabsContent>
            <TabsContent value="info" className="glass space-y-5 rounded-2xl p-5 text-sm">
              <p className="leading-relaxed text-muted-foreground">
                {t.description || "No description."}
              </p>
              <dl className="grid gap-3 sm:grid-cols-2">
                {[
                  ["Creator", short(t.creator), explorerAddress(t.creator)],
                  ["Total supply", fmtNum(t.reserves.totalSupply), null],
                  ["On bonding curve", fmtNum(t.reserves.saleSupply), null],
                  [
                    "DEX liquidity allocation",
                    fmtNum(t.reserves.totalSupply - t.reserves.saleSupply),
                    null,
                  ],
                  ["Trade fee", `${t.reserves.feeBps / 100}%`, null],
                  [
                    "Bonding curve",
                    t.curveAddress ? short(t.curveAddress) : "—",
                    t.curveAddress ? explorerAddress(t.curveAddress) : null,
                  ],
                  [
                    "DEX pair",
                    t.pairAddress ? short(t.pairAddress) : "Not yet",
                    t.pairAddress ? explorerAddress(t.pairAddress) : null,
                  ],
                ].map(([k, v, href]) => (
                  <div key={k} className="rounded-lg bg-surface/60 p-3">
                    <dt className="text-xs text-muted-foreground">{k}</dt>
                    <dd className="mt-1 font-mono text-xs">
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noreferrer"
                          className="transition hover:text-primary-glow"
                        >
                          {v}
                        </a>
                      ) : (
                        v
                      )}
                    </dd>
                  </div>
                ))}
              </dl>
            </TabsContent>
          </Tabs>
        </div>
        <div className="space-y-4 lg:sticky lg:top-24 lg:self-start">
          <SwapPanel t={t} />
          <TokenInfoPanel t={t} trades={trades} />
        </div>
      </div>
    </div>
  );
}

function Holder({ label, pct }: { label: string; pct: number }) {
  return (
    <div className="text-sm">
      <div className="flex justify-between font-mono text-xs">
        <span>{label}</span>
        <span>{pct.toFixed(2)}%</span>
      </div>
      <div className="mt-1 h-1.5 rounded-full bg-surface">
        <div
          className="h-full rounded-full bg-gradient-primary"
          style={{ width: `${Math.min(100, pct)}%` }}
        />
      </div>
    </div>
  );
}

function SwapPanel({ t }: { t: TokenView }) {
  const { address, open } = useWallet();
  const qc = useQueryClient();
  const doIndex = useServerFn(indexTx);
  const submissionLock = useRef(createSubmissionLock());
  const side = Route.useSearch().side ?? "buy";
  const navigate = Route.useNavigate();
  const [amt, setAmt] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const nativeBalance = useQuery(tradeBalanceQuery(address, null));
  const tokenBalance = useQuery(tradeBalanceQuery(address, t.address as Address));
  const activeBalance = side === "buy" ? nativeBalance : tokenBalance;
  const balance = activeBalance.isError ? undefined : activeBalance.data;
  const inUnit = side === "buy" ? "zkLTC" : t.symbol;
  const balanceText = balance === undefined ? null : formatUnits(balance, 18);

  useEffect(() => {
    setAmt("");
    setConfirm(false);
  }, [address, t.address]);

  const n = Number(amt);
  const quote = useMemo(() => {
    if (!(n > 0)) return null;
    try {
      return side === "buy" ? quoteBuy(t.reserves, n) : quoteSell(t.reserves, n);
    } catch (e) {
      return { error: (e as Error).message };
    }
  }, [n, side, t.reserves]);
  const err =
    quote && "error" in quote
      ? quote.error
      : address && n > 0 && tradeBalanceError(amt, balance, inUnit)
        ? tradeBalanceError(amt, balance, inUnit)
        : side === "buy" && t.maxBuy && n > t.maxBuy
          ? `Max buy is ${t.maxBuy} zkLTC per transaction`
          : !t.curveAddress
            ? "Curve not indexed yet"
            : null;
  const q = quote && !("error" in quote) ? quote : null;

  const submit = async () => {
    if (!address || !q || !t.curveAddress || busy || err) return;
    if (!submissionLock.current.acquire()) return;
    setBusy(true);
    try {
      const freshBalance = await qc.fetchQuery(
        tradeBalanceQuery(address, side === "buy" ? null : (t.address as Address)),
      );
      const balanceError = tradeBalanceError(amt, freshBalance, inUnit);
      if (balanceError) throw new Error(balanceError);
      if (side === "buy" && !(await antiBotCheck(address, n))) {
        toast.error("Blocked by anti-bot protection", {
          description:
            "Cooldown, max transaction size or blacklist — wait a moment and try a smaller amount.",
        });
        return;
      }
      const hash =
        side === "buy"
          ? await buyOnchain(address, t.curveAddress as Address, amt, q.tokenAmount)
          : await sellOnchain(
              address,
              t.address as Address,
              t.curveAddress as Address,
              amt,
              q.baseAmount,
            );
      setAmt("");
      for (const key of ["token", "tokens", "portfolio", "trade-balance", "live-trades"])
        void qc.invalidateQueries({ queryKey: [key] });
      let indexingError: string | undefined;
      try {
        const r = await doIndex({ data: { txHash: hash } });
        indexingError = "error" in r ? r.error : undefined;
      } catch {
        indexingError = "Trade confirmed. Market history will update automatically.";
      }
      toast.success(
        side === "buy"
          ? `Bought ~${fmtNum(q.tokenAmount)} ${t.symbol}`
          : `Sold for ~${q.baseAmount.toFixed(4)} zkLTC`,
        {
          description: indexingError,
          action: {
            label: "View tx",
            onClick: () => window.open(explorerTx(hash), "_blank", "noopener"),
          },
        },
      );
      setAmt("");
      qc.invalidateQueries({ queryKey: ["token"] });
      qc.invalidateQueries({ queryKey: ["tokens"] });
      qc.invalidateQueries({ queryKey: ["portfolio"] });
      qc.invalidateQueries({ queryKey: ["trade-balance"] });
    } catch (e) {
      toast.error(walletError(e));
    } finally {
      submissionLock.current.release();
      setBusy(false);
    }
  };

  const outUnit = side === "buy" ? t.symbol : "zkLTC";
  const out = q ? (side === "buy" ? q.tokenAmount : q.baseAmount) : 0;
  const presets =
    side === "buy"
      ? ["0.1", "0.5", "1", "5"]
      : ([25, 50, 100] as const).map((p) => sellBalancePreset(tokenBalance.data ?? 0n, p));

  return (
    <div className="glass rounded-2xl p-5">
      <div className="mb-4 flex items-center justify-between">
        <span className="font-semibold">Trade</span>
        <Change v={t.change24h} />
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface p-1">
        {(["buy", "sell"] as const).map((s) => (
          <Button
            key={s}
            variant="ghost"
            onClick={() => {
              navigate({ search: { side: s }, replace: true });
              setAmt("");
            }}
            className={cn(
              "rounded-lg py-2 text-sm font-semibold capitalize transition",
              side === s
                ? s === "buy"
                  ? "bg-success/20 text-success"
                  : "bg-danger/20 text-danger"
                : "text-muted-foreground",
            )}
          >
            {s}
          </Button>
        ))}
      </div>
      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
        <span>You pay ({inUnit})</span>
        <div className="flex min-w-0 items-center gap-1.5">
          <span
            title={balanceText ?? undefined}
            aria-label={`${inUnit} balance`}
            className="break-all font-mono"
          >
            Balance:{" "}
            {!address
              ? "—"
              : activeBalance.isPending
                ? "Loading…"
                : balanceText === null
                  ? "Unavailable"
                  : `${Number(balanceText) > 0 && Number(balanceText) < 0.00000001 ? "<0.00000001" : Number(balanceText).toLocaleString("en-US", { maximumFractionDigits: 8 })} ${inUnit}`}
          </span>
          {address && (
            <Button
              variant="ghost"
              size="icon"
              className="size-6 shrink-0"
              aria-label="Refresh balance"
              title="Refresh balance"
              disabled={activeBalance.isFetching}
              onClick={() => {
                void activeBalance.refetch();
              }}
            >
              <RefreshCw className={cn("size-3", activeBalance.isFetching && "animate-spin")} />
            </Button>
          )}
        </div>
      </div>
      {address && activeBalance.isError && (
        <p className="mt-1 text-xs text-danger">
          Could not read wallet balance. Retry the balance refresh.
        </p>
      )}
      <Input
        type="number"
        min="0"
        value={amt}
        onChange={(e) => setAmt(e.target.value)}
        placeholder="0.0"
        className="mt-1.5 h-12 font-mono text-lg"
        disabled={t.graduated}
      />
      <div className="mt-2 flex gap-1.5">
        {presets.map((v, i) => (
          <Button
            key={i}
            variant="secondary"
            size="sm"
            disabled={
              t.graduated ||
              (side === "sell" &&
                (!address || tokenBalance.isError || tokenBalance.data === undefined))
            }
            onClick={() => setAmt(v)}
            className="rounded-md bg-surface px-2 py-1 font-mono text-xs text-muted-foreground hover:text-foreground"
          >
            {side === "buy" ? v : ["25%", "50%", "Max"][i]}
          </Button>
        ))}
      </div>
      <div className="mt-4 space-y-1.5 rounded-xl bg-surface/60 p-3 text-sm">
        <div className="text-xs text-muted-foreground">You receive (est.)</div>
        <div className="font-mono text-lg">
          {fmtNum(out, 4)} {outUnit}
        </div>
        {q && (
          <div className="space-y-0.5 pt-1 font-mono text-[11px] text-muted-foreground">
            <div className="flex justify-between">
              <span>Fee ({t.reserves.feeBps / 100}%)</span>
              <span>{q.fee.toFixed(5)} zkLTC</span>
            </div>
            <div className="flex justify-between">
              <span>Price impact</span>
              <span className={Math.abs(q.priceImpact) > 5 ? "text-danger" : ""}>
                {q.priceImpact.toFixed(2)}%
              </span>
            </div>
            <div className="flex justify-between">
              <span>Slippage tolerance</span>
              <span>{CURVE.slippage * 100}%</span>
            </div>
            {q.capped && (
              <div className="text-primary-glow">
                Capped at remaining curve supply — this buy graduates the token.
              </div>
            )}
          </div>
        )}
        {err && <div className="text-xs text-danger">{err}</div>}
      </div>
      <Button
        className="mt-4 h-11 w-full bg-gradient-primary shadow-glow"
        disabled={t.graduated || busy || (!!address && (!q || !!err || balance === undefined))}
        onClick={() => (address ? setConfirm(true) : open())}
      >
        {busy ? (
          <Loader2 className="animate-spin" />
        ) : t.graduated ? (
          "Trading moved to DEX"
        ) : address ? (
          `${side === "buy" ? "Buy" : "Sell"} ${t.symbol}`
        ) : (
          "Connect wallet"
        )}
      </Button>
      <AlertDialog open={confirm} onOpenChange={setConfirm}>
        <AlertDialogContent className="bg-card">
          <AlertDialogHeader>
            <AlertDialogTitle>Confirm {side}</AlertDialogTitle>
            <AlertDialogDescription>
              {amt} {inUnit} → ~{fmtNum(out, 4)} {outUnit}. Fee {q?.fee.toFixed(5)} zkLTC, price
              impact {q?.priceImpact.toFixed(2)}%.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={busy || !!err || balance === undefined} onClick={submit}>
              Confirm
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function LinkChip({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noreferrer"
      className="inline-flex items-center gap-1 rounded-md bg-surface px-2.5 py-1 text-xs text-muted-foreground transition hover:text-foreground"
    >
      {children}
      <ExternalLink className="size-3" />
    </a>
  );
}
