import { createFileRoute, notFound } from "@tanstack/react-router";
import { useQuery, useQueryClient, useSuspenseQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useState, useRef } from "react";
import { createSubmissionLock } from "@/lib/submission-lock";
import { Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
import { fmtNum } from "@/lib/tokens";
import { tokenQuery } from "@/lib/queries";
import { indexTx, type TokenView } from "@/lib/launchpad.functions";
import { formatUnits, type Address } from "viem";
import { tradeBalanceQuery, sellBalancePreset, tradeBalanceError } from "@/lib/web3/trade-balances";
import { antiBotCheck, buyOnchain, sellOnchain, walletError } from "@/lib/web3/actions";
import { explorerTx } from "@/lib/web3/chain";
import { CURVE, quoteBuy, quoteSell } from "@/lib/curve";
import { supabase } from "@/integrations/supabase/client";
import { Change } from "@/components/orvex/Change";
import { PriceChart } from "@/components/orvex/PriceChart";
import { TokenInfoPanel } from "@/components/orvex/TokenInfoPanel";
import { useWallet } from "@/components/orvex/wallet";
import { TokenHeader } from "@/components/orvex/token/TokenHeader";
import { GraduationCard } from "@/components/orvex/token/GraduationCard";
import { PositionCard } from "@/components/orvex/token/PositionCard";
import { TokenTabs } from "@/components/orvex/token/TokenTabs";
import { MarketError, MarketNotFound } from "@/components/orvex/RouteFeedback";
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

  return (
    <div className="space-y-6">
      <TokenHeader t={t} />
      <div className="grid min-w-0 grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_360px] lg:grid-rows-[auto_1fr]">
        <div className="min-w-0 space-y-6">
          <PriceChart trades={trades} token={t} />
          <GraduationCard t={t} />
        </div>
        <aside className="min-w-0 space-y-4 lg:col-start-2 lg:row-span-2 lg:row-start-1">
          <SwapPanel t={t} />
          <PositionCard t={t} trades={trades} />
          <TokenInfoPanel t={t} trades={trades} />
        </aside>
        <div className="min-w-0">
          <TokenTabs key={t.id} t={t} trades={trades} />
        </div>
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
