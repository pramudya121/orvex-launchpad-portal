// Server-only LitVM reader/indexer. The chain is the source of truth; the database is an index
// used for lists, charts, leaderboard and token metadata (logo, description, socials).
import {
  createPublicClient,
  formatEther,
  http,
  parseEventLogs,
  type Address,
  type Hash,
} from "viem";
import { bondingCurveAbi, factoryAbi, launchTokenAbi } from "./web3/abi";
import { CONTRACTS, litvm } from "./web3/chain";
import { factoryDiscoveryPage, findLaunchBlock, scanWindow } from "./chain-index";
import { boundedMap } from "./bounded-map";

// The configured multicall address reverts on LiteForge; use direct RPC calls.
export const chainClient = () =>
  createPublicClient({
    chain: litvm,
    transport: http(undefined, { timeout: 15_000, retryCount: 1 }),
  });
type Admin = (typeof import("@/integrations/supabase/client.server"))["supabaseAdmin"];
const n = (v: bigint) => Number(formatEther(v));

/** Reads the live state of one bonding curve. */
export async function readCurve(curve: Address) {
  const c = chainClient();
  const r = (functionName: string) =>
    c.readContract({
      address: curve,
      abi: bondingCurveAbi,
      functionName: functionName as never,
    }) as Promise<unknown>;
  const [res, sale, total, pFee, cFee, graduated, pair, maxBuy] = await boundedMap(
    ["getReserves", "TOKENS_FOR_SALE", "TOTAL_SUPPLY", "protocolFeeBps", "creatorFeeBps", "graduated", "pair", "maxBuyEth"],
    (name) => name === "maxBuyEth" ? r(name).catch(() => 0n) : r(name),
  );
  const [vToken, vEth, rToken, rEth] = res as [bigint, bigint, bigint, bigint];
  const saleSupply = n(sale as bigint);
  return {
    virtual_token: n(vToken),
    virtual_base: n(vEth),
    real_base: n(rEth),
    tokens_sold: Math.min(saleSupply, Math.max(0, saleSupply - n(rToken))),
    sale_supply: saleSupply,
    total_supply: n(total as bigint),
    fee_bps: Number(pFee as bigint) + Number(cFee as bigint),
    graduated: graduated as boolean,
    pair_address:
      (pair as string) === "0x0000000000000000000000000000000000000000"
        ? null
        : (pair as string).toLowerCase(),
    max_buy: maxBuy ? n(maxBuy as bigint) : null,
  };
}

async function upsertToken(
  sb: Admin,
  token: Address,
  curve: Address,
  creator: Address,
  meta?: Record<string, string | undefined>,
) {
  const { data: existing, error: lookupError } = await sb
    .from("tokens")
    .select("id")
    .ilike("address", token)
    .maybeSingle();
  if (lookupError) throw new Error("Token lookup failed");
  const state = await readCurve(curve);
  if (existing) {
    const { error } = await sb
      .from("tokens")
      .update({ ...state, curve_address: curve.toLowerCase() })
      .eq("id", existing.id);
    if (error) throw new Error("Token state could not be saved");
    return existing.id;
  }
  const c = chainClient();
  const [name, symbol] = await Promise.all([
    c.readContract({ address: token, abi: launchTokenAbi, functionName: "name" }),
    c.readContract({ address: token, abi: launchTokenAbi, functionName: "symbol" }),
  ]);
  const { data: row, error } = await sb
    .from("tokens")
    .insert({
      address: token.toLowerCase(),
      curve_address: curve.toLowerCase(),
      creator: creator.toLowerCase(),
      name: String(name).slice(0, 64),
      symbol: String(symbol).toUpperCase().slice(0, 16),
      onchain: true,
      description: meta?.["description"] ?? "",
      logo_url: meta?.["logo"] || null,
      twitter: meta?.["twitter"] || null,
      telegram: meta?.["telegram"] || null,
      website: meta?.["website"] || null,
      ...state,
    })
    .select("id")
    .single();
  if (error) {
    if (error.code === "23505") {
      const { data: concurrent, error: concurrentError } = await sb
        .from("tokens")
        .select("id")
        .eq("address", token.toLowerCase())
        .maybeSingle();
      if (!concurrentError && concurrent) return concurrent.id;
    }
    throw new Error("Token could not be indexed");
  }
  return row?.id ?? null;
}

/** Stores Bought/Sold logs with event identity and block provenance. */
async function storeTradeLogs(
  sb: Admin,
  tokenId: string,
  logs: Parameters<typeof parseEventLogs>[0]["logs"],
  times: Map<bigint, string>,
  vEthAfter: number,
  vTokenAfter: number,
) {
  const parsed = parseEventLogs({ abi: bondingCurveAbi, logs, eventName: ["Bought", "Sold"] });
  for (const l of parsed) {
    const isBuy = l.eventName === "Bought";
    const a = l.args as {
      buyer?: Address;
      seller?: Address;
      ethIn?: bigint;
      tokensOut?: bigint;
      tokensIn?: bigint;
      ethOut?: bigint;
    };
    const base = n((isBuy ? a.ethIn : a.ethOut) ?? 0n),
      tok = n((isBuy ? a.tokensOut : a.tokensIn) ?? 0n);
    const { error } = await sb.from("token_trades").upsert(
      {
        token_id: tokenId,
        side: isBuy ? "buy" : "sell",
        base_amount: base,
        token_amount: tok,
        price: tok > 0 ? base / tok : vEthAfter / vTokenAfter,
        trader: String(isBuy ? a.buyer : a.seller).toLowerCase(),
        tx_hash: l.transactionHash.toLowerCase(),
        log_index: l.logIndex,
        block_number: Number(l.blockNumber),
        block_hash: l.blockHash,
        created_at: times.get(l.blockNumber) ?? new Date().toISOString(),
      },
      { onConflict: "tx_hash,log_index", ignoreDuplicates: true },
    );
    if (error) throw new Error("Trade event could not be saved");
  }
}

/** Indexes one confirmed transaction (token launch and/or trade). */
export async function indexTransaction(
  sb: Admin,
  hash: Hash,
  meta?: Record<string, string | undefined>,
) {
  const c = chainClient();
  const receipt = await c.waitForTransactionReceipt({ hash, timeout: 60_000 });
  if (receipt.status !== "success") return { error: "Transaction reverted" };
  let symbol: string | null = null;

  const launched = parseEventLogs({
    abi: factoryAbi,
    logs: receipt.logs,
    eventName: "TokenLaunched",
  }).filter((l) => l.address.toLowerCase() === CONTRACTS.factory.toLowerCase());
  for (const l of launched) {
    const own = l.args.creator.toLowerCase() === receipt.from.toLowerCase() ? meta : undefined;
    const id = await upsertToken(sb, l.args.token, l.args.curve, l.args.creator, own);
    if (id) {
      const { error } = await sb
        .from("tokens")
        .update({ launch_block: Number(receipt.blockNumber) })
        .eq("id", id);
      if (error) throw new Error("Launch block could not be saved");
    }
    symbol = String(l.args.symbol).toUpperCase();
  }

  const curves = [...new Set(receipt.logs.map((l) => l.address.toLowerCase()))];
  const block = await c.getBlock({ blockNumber: receipt.blockNumber });
  const times = new Map([
    [receipt.blockNumber, new Date(Number(block.timestamp) * 1000).toISOString()],
  ]);
  for (const curve of curves) {
    const { data: t, error: lookupError } = await sb
      .from("tokens")
      .select("id, symbol")
      .eq("curve_address", curve)
      .maybeSingle();
    if (lookupError) throw new Error("Curve lookup failed");
    if (!t) continue;
    const state = await readCurve(curve as Address);
    const { error: stateError } = await sb.from("tokens").update(state).eq("id", t.id);
    if (stateError) throw new Error("Curve state could not be saved");
    await storeTradeLogs(
      sb,
      t.id,
      receipt.logs.filter((l) => l.address.toLowerCase() === curve),
      times,
      state.virtual_base,
      state.virtual_token,
    );
    symbol = t.symbol;
  }
  if (!symbol) return { error: "No ForgePad launch or curve trade found in this transaction" };
  return { ok: true as const, symbol };
}

const LOG_WINDOW = 9_000n;

/** Scheduled, lease-protected discovery and fair bounded trade scanning. */
export async function syncChain(sb: Admin, force = false) {
  const owner = crypto.randomUUID();
  const { data: acquired, error: leaseError } = await sb.rpc("acquire_chain_sync_lease", {
    owner_id: owner,
    force_sync: force,
  });
  if (leaseError) throw new Error("Sync lease could not be acquired");
  if (!acquired) return;
  const started = Date.now();
  let completedBlock: number | undefined;
  try {
    const c = chainClient();
    const latest = await c.getBlockNumber();
    const len = Number(
      await c.readContract({
        address: CONTRACTS.factory,
        abi: factoryAbi,
        functionName: "getAllTokensLength",
      }),
    );
    const { data: checkpoint, error: cursorError } = await sb.from("chain_sync")
      .select("factory_cursor").eq("id", "factory").single();
    if (cursorError) throw new Error("Factory discovery cursor could not be loaded");
    const page = factoryDiscoveryPage(Number(checkpoint.factory_cursor), len);
    for (const i of page.indexes) {
      if (Date.now() - started > 55_000) return;
      const [token, curve, creator, createdAt] = (await c.readContract({
        address: CONTRACTS.factory,
        abi: factoryAbi,
        functionName: "allTokens",
        args: [BigInt(i)],
      })) as readonly [Address, Address, Address, bigint];
      const { data: existing, error: existingError } = await sb.from("tokens")
        .select("id, launch_block").eq("address", token.toLowerCase()).maybeSingle();
      if (existingError) throw new Error("Factory token lookup failed");
      if (existing?.launch_block !== null && existing?.launch_block !== undefined) {
        const { error } = await sb.from("chain_sync").update({ factory_cursor: i + 1 >= len ? 0 : i + 1 })
          .eq("id", "factory").eq("lease_id", owner);
        if (error) throw new Error("Discovery progress could not be saved");
        continue;
      }
      const id = existing?.id ?? (await upsertToken(sb, token, curve, creator));
      if (id) {
        const launchBlock = await findLaunchBlock(
          createdAt,
          latest,
          async (blockNumber) => (await c.getBlock({ blockNumber })).timestamp,
        );
        const { error } = await sb
          .from("tokens")
          .update({
            created_at: new Date(Number(createdAt) * 1000).toISOString(),
            launch_block: Number(launchBlock),
          })
          .eq("id", id);
        if (error) throw new Error("Launch timestamp could not be saved");
      }
      const { error: progressError } = await sb.from("chain_sync")
        .update({ factory_cursor: i + 1 >= len ? 0 : i + 1 }).eq("id", "factory").eq("lease_id", owner);
      if (progressError) throw new Error("Discovery progress could not be saved");
    }

    const { data: tokens, error: tokensError } = await sb
      .from("tokens")
      .select("id, curve_address, synced_block, launch_block, graduated")
      .eq("onchain", true)
      .not("curve_address", "is", null)
      .order("synced_block", { ascending: true })
      .order("id", { ascending: true })
      .limit(12);
    if (tokensError) throw new Error("Curves could not be loaded");
    for (const t of tokens ?? []) {
      if (Date.now() - started > 55_000) return;
      if (t.launch_block === null) throw new Error("Launch block must be resolved before scanning");
      const window = scanWindow(BigInt(t.synced_block), BigInt(t.launch_block), latest, LOG_WINDOW);
      if (!window) continue;
      const { from, end } = window;
      const curve = t.curve_address as Address;
      const logs = await c.getLogs({ address: curve, fromBlock: from, toBlock: end });
      const state = await readCurve(curve);
      if (logs.length) {
        const blocks = [
          ...new Set(logs.flatMap((l) => (l.blockNumber === null ? [] : [l.blockNumber]))),
        ];
        const times = new Map<bigint, string>();
        await boundedMap(
          blocks, async (b) =>
            times.set(
              b,
              new Date(
                Number((await c.getBlock({ blockNumber: b })).timestamp) * 1000,
              ).toISOString(),
            ),
        );
        await storeTradeLogs(
          sb,
          t.id,
          logs as never,
          times,
          state.virtual_base,
          state.virtual_token,
        );
      }
      const { error } = await sb
        .from("tokens")
        .update({ ...state, synced_block: Number(end) })
        .eq("id", t.id)
        .eq("synced_block", t.synced_block);
      if (error) throw new Error("Curve checkpoint could not be saved");
    }
    completedBlock = Number(latest);
  } finally {
    const { error } = await sb.rpc("release_chain_sync_lease", {
      owner_id: owner,
      ...(completedBlock === undefined ? {} : { completed_block: completedBlock }),
    });
    if (error) throw new Error("Sync lease could not be released");
  }
}
