import { createFileRoute } from "@tanstack/react-router";
import { useInfiniteQuery } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { LayoutGrid, List, Search, X, Compass } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { tokenPagesQuery } from "@/lib/queries";
import {
  filterMarket,
  MARKET_SORTS,
  MARKET_WINDOWS,
  type MarketSort,
  type MarketWindow,
} from "@/lib/market";
import { TokenCard, TokenCardSkeleton } from "@/components/orvex/TokenCard";
import { MarketTable } from "@/components/orvex/MarketTable";
import { MarketStatus } from "@/components/orvex/MarketStatus";
import { useWatchlist } from "@/components/orvex/Watchlist";
import { MarketError, MarketNotFound } from "@/components/orvex/RouteFeedback";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/explore")({
  validateSearch: (
    s: Record<string, unknown>,
  ): {
    q?: string;
    sort?: MarketSort;
    stage?: string;
    view?: "grid" | "list";
    win?: MarketWindow;
  } => ({
    q: typeof s["q"] === "string" ? s["q"] : "",
    sort: MARKET_SORTS.includes(s["sort"] as MarketSort)
      ? (s["sort"] as MarketSort)
      : ("new" as MarketSort),
    stage: ["all", "curve", "graduated", "favorites"].includes(String(s["stage"]))
      ? String(s["stage"])
      : "all",
    view: s["view"] === "list" ? ("list" as const) : ("grid" as const),
    win: MARKET_WINDOWS.includes(s["win"] as (typeof MARKET_WINDOWS)[number])
      ? (s["win"] as MarketWindow)
      : ("24h" as MarketWindow),
  }),
  head: () => ({
    meta: [
      { title: "Explore Tokens — ForgePad" },
      {
        name: "description",
        content: "Live token markets, bonding curve progress and watchlists on ForgePad.",
      },
      { property: "og:title", content: "Explore Tokens — ForgePad" },
      { property: "og:description", content: "Discover token markets on LitVM LiteForge." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  loaderDeps: ({ search }) => ({ q: search.q ?? "", stage: search.stage ?? "all" }),
  loader: ({ context, deps }) =>
    context.queryClient.ensureInfiniteQueryData(
      tokenPagesQuery(deps.q, deps.stage as "all" | "curve" | "graduated" | "favorites"),
    ),
  pendingComponent: () => (
    <div className="token-grid">
      {Array.from({ length: 12 }, (_, i) => (
        <TokenCardSkeleton key={i} />
      ))}
    </div>
  ),
  errorComponent: MarketError,
  notFoundComponent: MarketNotFound,
  component: Explore,
});
const labels = {
  new: "Newest",
  mc: "Market cap",
  vol: "Volume",
  prog: "Curve progress",
  change: "Top gainers",
  old: "Oldest",
};
function Explore() {
  const search = Route.useSearch();
  const s = {
    q: search.q ?? "",
    sort: search.sort ?? "new",
    stage: search.stage ?? "all",
    view: search.view ?? "grid",
    win: search.win ?? "24h",
  };
  const navigate = Route.useNavigate();
  const [searchInput, setSearchInput] = useState(s.q);
  useEffect(() => {
    setSearchInput(s.q);
  }, [s.q]);
  useEffect(() => {
    if (searchInput === s.q) return;
    const timer = setTimeout(() => {
      void navigate({ search: (old) => ({ ...old, q: searchInput }), replace: true });
    }, 350);
    return () => clearTimeout(timer);
  }, [searchInput, s.q, navigate]);
  const { favorites } = useWatchlist();
  const pages = useInfiniteQuery(
    tokenPagesQuery(s.q, s.stage as "all" | "curve" | "graduated" | "favorites", favorites),
  );
  const data = useMemo(
    () => [
      ...new Map((pages.data?.pages.flatMap((p) => p.tokens) ?? []).map((t) => [t.id, t])).values(),
    ],
    [pages.data],
  );
  const update = (value: Partial<typeof s>) =>
    navigate({ search: (old) => ({ ...old, ...value }), replace: true });
  const list = useMemo(
    () => filterMarket(data, s.q, s.sort, s.stage, favorites, s.win),
    [data, s.q, s.sort, s.stage, favorites, s.win],
  );
  return (
    <div className="space-y-6">
      <section className="glass relative overflow-hidden rounded-2xl p-5 sm:p-6">
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 size-56 rounded-full bg-primary/20 blur-3xl"
        />
        <div className="relative grid grid-cols-[minmax(0,1fr)_auto] items-start gap-4">
          <div className="min-w-0">
            <div className="mb-2 text-[10px] font-semibold uppercase tracking-widest text-primary">
              ForgePad Markets
            </div>
            <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Explore</h1>
            <p className="mt-2 text-sm text-muted-foreground">
              {data.length} tokens · LitVM LiteForge testnet
            </p>
          </div>
          <MarketStatus />
        </div>
      </section>
      <div
        role="tablist"
        aria-label="Token stage"
        className="inline-flex max-w-full flex-wrap gap-1 rounded-xl border border-border bg-card/60 p-1"
      >
        {(
          [
            ["all", "All tokens"],
            ["curve", "Bonding curve"],
            ["graduated", "Graduated"],
            ["favorites", "Watchlist"],
          ] as const
        ).map(([k, l]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={s.stage === k}
            onClick={() => update({ stage: k })}
            className={cn(
              "inline-flex items-center gap-2 rounded-lg px-3 py-1.5 text-sm transition",
              s.stage === k
                ? "bg-primary/20 text-primary-glow ring-1 ring-primary/40"
                : "text-muted-foreground hover:bg-surface hover:text-foreground",
            )}
          >
            {l}
            {k === "favorites" && (
              <span className="font-mono text-xs text-muted-foreground">{favorites.length}</span>
            )}
          </button>
        ))}
      </div>
      <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_auto_auto]">
        <div className="relative max-w-md">
          <Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search tokens"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search name, symbol or address"
            className="pl-9 pr-9"
          />
          {searchInput && (
            <Button
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0"
              aria-label="Clear search"
              onClick={() => {
                setSearchInput("");
                void update({ q: "" });
              }}
            >
              <X />
            </Button>
          )}
        </div>
        <select
          aria-label="Sort tokens"
          value={s.sort}
          onChange={(e) => update({ sort: e.target.value as MarketSort })}
          className="h-9 rounded-md border border-input bg-card px-3 text-xs"
        >
          {MARKET_SORTS.map((k) => (
            <option key={k} value={k}>
              {labels[k]}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 rounded-full border border-input bg-card p-1">
            {MARKET_WINDOWS.map((w) => (
              <Button
                key={w}
                variant={s.win === w ? "default" : "ghost"}
                size="sm"
                aria-pressed={s.win === w}
                onClick={() => update({ win: w })}
                className="h-7 rounded-full px-3 text-xs"
              >
                {w === "all" ? "All" : w.toUpperCase()}
              </Button>
            ))}
          </div>
        </div>
        <div className="flex gap-1">
          <Button
            variant={s.view === "grid" ? "secondary" : "ghost"}
            size="icon"
            aria-label="Grid view"
            onClick={() => update({ view: "grid" })}
          >
            <LayoutGrid />
          </Button>
          <Button
            variant={s.view === "list" ? "secondary" : "ghost"}
            size="icon"
            aria-label="Table view"
            onClick={() => update({ view: "list" })}
          >
            <List />
          </Button>
        </div>
      </div>
      <div className="flex justify-between text-[11px] text-muted-foreground">
        <span>
          {list.length} loaded results{pages.hasNextPage ? " · More available" : ""}
        </span>
        <span>USD estimates · zkLTC reference $85</span>
      </div>
      {pages.isPending ? (
        <div className="token-grid">
          {Array.from({ length: 6 }, (_, i) => (
            <TokenCardSkeleton key={i} />
          ))}
        </div>
      ) : !list.length ? (
        <div className="border-y border-border py-16 text-center">
          <Compass className="mx-auto size-8 text-muted-foreground" />
          <h2 className="mt-4 font-semibold">
            {data.length ? "No tokens match" : "No launches yet"}
          </h2>
          <p className="mt-2 text-sm text-muted-foreground">
            {data.length
              ? "Adjust your filters to see more markets."
              : "Confirmed factory launches will appear here."}
          </p>
          <Button
            className="mt-5"
            variant="outline"
            onClick={() => update({ q: "", stage: "all", sort: "new" })}
          >
            Reset filters
          </Button>
        </div>
      ) : s.view === "grid" ? (
        <div className="token-grid">
          {list.map((t) => (
            <TokenCard key={t.id} t={t} win={s.win} />
          ))}
        </div>
      ) : (
        <MarketTable tokens={list} win={s.win} />
      )}
      {pages.isError && (
        <div
          role="alert"
          className="flex items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 p-4 text-sm"
        >
          <span>Token list unavailable.</span>
          <Button variant="outline" size="sm" onClick={() => pages.refetch()}>
            Retry
          </Button>
        </div>
      )}
      {pages.hasNextPage && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            disabled={pages.isFetchingNextPage}
            onClick={() => pages.fetchNextPage()}
          >
            {pages.isFetchingNextPage ? "Loading…" : "Load more tokens"}
          </Button>
        </div>
      )}
      <p className="text-[10px] text-muted-foreground">
        Raised is curve funding, not DEX liquidity. Holder counts reflect indexed curve trades, not
        token transfers.
      </p>
    </div>
  );
}
