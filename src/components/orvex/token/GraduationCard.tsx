import { ExternalLink } from "lucide-react";
import type { TokenView } from "@/lib/launchpad.functions";
import { baseToGraduate } from "@/lib/curve";
import { fmtNum } from "@/lib/tokens";
import { explorerAddress } from "@/lib/web3/chain";
import { CurveProgress } from "../CurveProgress";

export function GraduationCard({ t }: { t: TokenView }) {
  const remaining = Math.max(0, t.reserves.saleSupply - t.reserves.tokensSold);
  const needed = baseToGraduate(t.reserves);
  const items = [
    ["Sold on curve", `${fmtNum(t.reserves.tokensSold)} ${t.symbol}`],
    ["Remaining", `${fmtNum(remaining)} ${t.symbol}`],
    ["Est. to graduate", needed === null ? "—" : `${needed.toFixed(3)} zkLTC`],
  ];

  return (
    <section className="glass rounded-2xl p-5">
      <h2 className="mb-3 font-semibold">Graduation progress</h2>
      <CurveProgress value={t.progress} graduated={t.graduated} />
      {t.graduated ? (
        <div className="mt-3 text-sm text-muted-foreground">
          The curve is complete and liquidity has moved to the DEX.
          {t.pairAddress && (
            <a
              href={explorerAddress(t.pairAddress)}
              target="_blank"
              rel="noreferrer"
              className="ml-1 inline-flex items-center gap-1 text-primary-glow"
            >
              View DEX pair <ExternalLink className="size-3" />
            </a>
          )}
        </div>
      ) : (
        <dl className="mt-4 grid gap-3 sm:grid-cols-3">
          {items.map(([label, value]) => (
            <div key={label} className="rounded-lg bg-surface/60 p-3">
              <dt className="text-xs text-muted-foreground">{label}</dt>
              <dd className="mt-1 font-mono text-sm font-semibold">{value}</dd>
            </div>
          ))}
        </dl>
      )}
    </section>
  );
}
