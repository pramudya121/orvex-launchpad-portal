import { useMemo, useState } from "react";
import { Copy, Download, ExternalLink } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { TokenView, TradeView } from "@/lib/launchpad.functions";
import { csvCell } from "@/lib/csv";
import { fmtAge, fmtNum, short } from "@/lib/tokens";
import { explorerAddress, explorerTx } from "@/lib/web3/chain";
import { cn } from "@/lib/utils";
import { useWallet } from "../wallet";
import { copyText } from "./copy";

const PAGE = 25;
const FILTERS = [
  ["all", "All"],
  ["buy", "Buys"],
  ["sell", "Sells"],
  ["mine", "My trades"],
] as const;
type Filter = (typeof FILTERS)[number][0];

export function TokenTabs({ t, trades }: { t: TokenView; trades: TradeView[] }) {
  return (
    <Tabs defaultValue="trades" className="min-w-0">
      <TabsList>
        <TabsTrigger value="trades">Trades</TabsTrigger>
        <TabsTrigger value="holders">Holders</TabsTrigger>
        <TabsTrigger value="about">About</TabsTrigger>
      </TabsList>
      <TabsContent value="trades" className="glass overflow-hidden rounded-2xl">
        <Trades t={t} trades={trades} />
      </TabsContent>
      <TabsContent value="holders" className="glass rounded-2xl p-5">
        <Holders t={t} trades={trades} />
      </TabsContent>
      <TabsContent value="about" className="glass rounded-2xl p-5">
        <About t={t} />
      </TabsContent>
    </Tabs>
  );
}

function Trades({ t, trades }: { t: TokenView; trades: TradeView[] }) {
  const { address } = useWallet();
  const [filter, setFilter] = useState<Filter>("all");
  const [limit, setLimit] = useState(PAGE);
  const me = address?.toLowerCase();
  const rows = trades.filter((x) =>
    filter === "all" ? true : filter === "mine" ? x.trader.toLowerCase() === me : x.side === filter,
  );

  const exportCsv = () => {
    const lines = [
      ["time", "side", "zkLTC", t.symbol, "price_zkLTC", "trader", "tx_hash"],
      ...rows.map((x) => [
        x.createdAt,
        x.side,
        String(x.baseAmount),
        String(x.tokenAmount),
        String(x.price),
        x.trader,
        x.txHash ?? "",
      ]),
    ];
    const url = URL.createObjectURL(
      new Blob([lines.map((l) => l.map(csvCell).join(",")).join("\n")], { type: "text/csv" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = `${t.symbol}-trades.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border p-3">
        <div className="flex flex-wrap gap-1">
          {FILTERS.map(([value, label]) => (
            <Button
              key={value}
              size="sm"
              variant={filter === value ? "secondary" : "ghost"}
              aria-pressed={filter === value}
              onClick={() => {
                setFilter(value);
                setLimit(PAGE);
              }}
            >
              {label}
            </Button>
          ))}
        </div>
        <Button size="sm" variant="ghost" disabled={!rows.length} onClick={exportCsv}>
          <Download /> Export CSV
        </Button>
      </div>
      {rows.length === 0 ? (
        <div className="p-8 text-center text-sm text-muted-foreground">
          {filter === "mine" && !address
            ? "Connect your wallet to see your trades."
            : "No trades yet."}
        </div>
      ) : (
        <Table className="whitespace-nowrap font-mono text-xs">
          <TableHeader>
            <TableRow>
              <TableHead>Side</TableHead>
              <TableHead>zkLTC</TableHead>
              <TableHead>{t.symbol}</TableHead>
              <TableHead>Price (zkLTC)</TableHead>
              <TableHead>Trader</TableHead>
              <TableHead>Age</TableHead>
              <TableHead className="text-right">Tx</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.slice(0, limit).map((x) => (
              <TableRow key={x.id}>
                <TableCell
                  className={cn("font-semibold", x.side === "buy" ? "text-success" : "text-danger")}
                >
                  {x.side.toUpperCase()}
                </TableCell>
                <TableCell>{x.baseAmount.toFixed(4)}</TableCell>
                <TableCell>{fmtNum(x.tokenAmount)}</TableCell>
                <TableCell>{x.price.toPrecision(4)}</TableCell>
                <TableCell>
                  <a
                    href={explorerAddress(x.trader)}
                    target="_blank"
                    rel="noreferrer"
                    className="transition hover:text-primary-glow"
                  >
                    {x.trader.toLowerCase() === me ? "You" : short(x.trader)}
                  </a>
                </TableCell>
                <TableCell className="text-muted-foreground">{fmtAge(x.createdAt)}</TableCell>
                <TableCell className="text-right">
                  {x.txHash && (
                    <a
                      href={explorerTx(x.txHash)}
                      target="_blank"
                      rel="noreferrer"
                      aria-label="View transaction"
                      className="inline-flex text-muted-foreground hover:text-foreground"
                    >
                      <ExternalLink className="size-3.5" />
                    </a>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
      {rows.length > limit && (
        <div className="border-t border-border p-2 text-center">
          <Button variant="ghost" size="sm" onClick={() => setLimit(limit + PAGE)}>
            Show more
          </Button>
        </div>
      )}
    </>
  );
}

function Holders({ t, trades }: { t: TokenView; trades: TradeView[] }) {
  const { address } = useWallet();
  const holders = useMemo(() => {
    const balances = new Map<string, number>();
    for (const x of trades) {
      const key = x.trader.toLowerCase();
      balances.set(key, (balances.get(key) ?? 0) + (x.side === "buy" ? 1 : -1) * x.tokenAmount);
    }
    return [...balances.entries()]
      .filter(([, v]) => v > 1e-6)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 10);
  }, [trades]);
  const total = t.reserves.totalSupply;
  const unsold = total - t.reserves.tokensSold;

  return (
    <div className="space-y-4">
      <Holder label="Unsold curve & liquidity supply" amount={unsold} total={total} />
      {holders.map(([a, v], i) => {
        const tags = [
          a === t.creator.toLowerCase() && "creator",
          a === address?.toLowerCase() && "you",
        ].filter(Boolean);
        return (
          <Holder
            key={a}
            label={`${i + 1}. ${short(a)}${tags.length ? ` (${tags.join(", ")})` : ""}`}
            href={explorerAddress(a)}
            amount={v}
            total={total}
          />
        );
      })}
      <p className="text-[11px] text-muted-foreground">
        Top holders estimated from indexed curve trades; wallet transfers are not included.
      </p>
    </div>
  );
}

function Holder({
  label,
  href,
  amount,
  total,
}: {
  label: string;
  href?: string;
  amount: number;
  total: number;
}) {
  const pct = total > 0 ? (amount / total) * 100 : 0;
  return (
    <div>
      <div className="flex justify-between gap-3 font-mono text-xs">
        {href ? (
          <a href={href} target="_blank" rel="noreferrer" className="hover:text-primary-glow">
            {label}
          </a>
        ) : (
          <span>{label}</span>
        )}
        <span className="shrink-0">
          <span className="mr-3 text-muted-foreground">{fmtNum(amount)}</span>
          {pct.toFixed(2)}%
        </span>
      </div>
      <div className="mt-1.5 h-1.5 rounded-full bg-surface">
        <div
          className="h-full rounded-full bg-gradient-primary"
          style={{ width: `${Math.min(100, Math.max(0, pct))}%` }}
        />
      </div>
    </div>
  );
}

function About({ t }: { t: TokenView }) {
  const facts: [string, string][] = [
    ["Total supply", fmtNum(t.reserves.totalSupply)],
    ["Curve allocation", fmtNum(t.reserves.saleSupply)],
    ["DEX liquidity allocation", fmtNum(t.reserves.totalSupply - t.reserves.saleSupply)],
    ["Trade fee", `${t.reserves.feeBps / 100}%`],
    ["Max buy per transaction", t.maxBuy ? `${t.maxBuy} zkLTC` : "No limit"],
    ["Network", "LitVM"],
  ];
  const contracts: [string, string | null][] = [
    ["Token contract", t.address],
    ["Bonding curve", t.curveAddress],
    ["DEX pair", t.pairAddress],
    ["Creator", t.creator],
  ];

  return (
    <div className="space-y-6 text-sm">
      <div>
        <h3 className="font-semibold">About {t.name}</h3>
        <p className="mt-2 whitespace-pre-line break-words leading-relaxed text-muted-foreground">
          {t.description || "The creator has not added a description."}
        </p>
      </div>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-surface/60 p-3">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-1 font-mono text-xs">{value}</dd>
          </div>
        ))}
      </dl>
      <div>
        <h3 className="font-semibold">Addresses</h3>
        <dl className="mt-2 divide-y divide-border">
          {contracts.map(([label, value]) => (
            <div key={label} className="flex items-center justify-between gap-3 py-2">
              <dt className="text-muted-foreground">{label}</dt>
              <dd className="flex items-center gap-1 font-mono text-xs">
                {value ? (
                  <>
                    <a
                      href={explorerAddress(value)}
                      target="_blank"
                      rel="noreferrer"
                      className="transition hover:text-primary-glow"
                    >
                      {short(value)}
                    </a>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7"
                      aria-label={`Copy ${label} address`}
                      onClick={() => copyText(value, "Address copied")}
                    >
                      <Copy className="size-3" />
                    </Button>
                  </>
                ) : (
                  "Not yet"
                )}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
}
