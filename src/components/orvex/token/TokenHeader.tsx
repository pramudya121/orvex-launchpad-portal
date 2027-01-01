import { Copy, ExternalLink, Share2 } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { TokenView } from "@/lib/launchpad.functions";
import { explorerAddress } from "@/lib/web3/chain";
import { fmtAge, fmtUsd, short } from "@/lib/tokens";
import { normalizeSocial } from "@/lib/social-links";
import { cn } from "@/lib/utils";
import { Change } from "../Change";
import { TokenLogo } from "../TokenLogo";
import { FavoriteButton } from "../Watchlist";
import { copyText } from "./copy";

export function TokenHeader({ t }: { t: TokenView }) {
  const links = [
    ["Website", normalizeSocial("website", t.website ?? "")],
    ["X", normalizeSocial("twitter", t.twitter ?? "")],
    ["Telegram", normalizeSocial("telegram", t.telegram ?? "")],
  ].filter(([, href]) => href);

  const shareOnX = () => {
    const url = new URL("https://x.com/intent/tweet");
    url.searchParams.set("text", `${t.name} ($${t.symbol}) on ForgePad`);
    url.searchParams.set("url", location.href);
    window.open(url, "_blank", "noopener");
  };

  const stats = [
    ["Market cap", fmtUsd(t.marketCapUsd)],
    ["Volume 24h", fmtUsd(t.volume24hUsd)],
    ["Total volume", fmtUsd(t.volumeAllUsd ?? 0)],
    ["Raised", `${t.realBase.toFixed(3)} zkLTC`],
    ["Holders", String(t.holders)],
    ["Trades 24h", String(t.trades24h)],
  ];

  return (
    <section className="overflow-hidden rounded-2xl border border-border bg-card">
      <div className="flex flex-col gap-5 p-5 sm:p-6 md:flex-row md:items-start md:justify-between">
        <div className="flex min-w-0 items-start gap-4">
          <TokenLogo symbol={t.symbol} url={t.logoUrl} size={72} />
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h1 className="break-words text-2xl font-bold sm:text-3xl">{t.name}</h1>
              <span className="font-mono text-sm text-muted-foreground">${t.symbol}</span>
              <span
                className={cn(
                  "rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider",
                  t.graduated ? "bg-success/15 text-success" : "bg-primary/15 text-primary-glow",
                )}
              >
                {t.graduated ? "Graduated" : "Bonding curve"}
              </span>
            </div>
            <div className="mt-1 text-xs text-muted-foreground">
              Created {fmtAge(t.createdAt)} ago by{" "}
              <a
                href={explorerAddress(t.creator)}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-foreground transition hover:text-primary-glow"
              >
                {short(t.creator)}
              </a>
            </div>
            {t.description && (
              <p className="mt-2 line-clamp-2 max-w-2xl break-words text-sm text-muted-foreground">
                {t.description}
              </p>
            )}
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => copyText(t.address, "Contract copied")}
                className="flex items-center gap-1.5 rounded-md bg-surface px-2.5 py-1 font-mono text-xs text-muted-foreground transition hover:text-foreground"
              >
                {short(t.address)} <Copy className="size-3" />
              </button>
              <LinkChip href={explorerAddress(t.address)}>Explorer</LinkChip>
              {links.map(([label, href]) => (
                <LinkChip key={label} href={href!}>
                  {label}
                </LinkChip>
              ))}
            </div>
          </div>
        </div>
        <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 md:flex-col md:items-end">
          <div className="md:text-right">
            <div className="font-mono text-3xl font-bold">{fmtUsd(t.priceUsd)}</div>
            <div className="mt-1 flex items-center gap-2 font-mono text-xs text-muted-foreground md:justify-end">
              <span>{t.price > 0 ? t.price.toPrecision(4) : "0"} zkLTC</span>
              <Change v={t.change24h} />
              <span>24h</span>
            </div>
          </div>
          <div className="flex gap-2">
            <FavoriteButton id={t.id} />
            <Button
              variant="secondary"
              size="icon"
              aria-label="Copy page link"
              title="Copy page link"
              onClick={() => copyText(location.href, "Link copied")}
            >
              <Share2 />
            </Button>
            <Button variant="secondary" onClick={shareOnX}>
              Share on X
            </Button>
          </div>
        </div>
      </div>
      <dl className="grid grid-cols-2 gap-px border-t border-border bg-border sm:grid-cols-3 lg:grid-cols-6">
        {stats.map(([label, value]) => (
          <div key={label} className="bg-card px-5 py-3">
            <dt className="text-[11px] uppercase tracking-wider text-muted-foreground">{label}</dt>
            <dd className="mt-1 truncate font-mono text-base font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
    </section>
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
