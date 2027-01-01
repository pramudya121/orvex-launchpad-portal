// Browser-side contract calls. Each returns the confirmed tx hash; the caller then
// asks the server to index it (indexTx) so lists, charts and leaderboard update.
import { parseEventLogs, parseEther, zeroAddress, type Address, type Hash } from "viem";
import {
  antiBotAbi,
  bondingCurveAbi,
  factoryAbi,
  feeManagerAbi,
  launchTokenAbi,
  referralAbi,
} from "./abi";
import { CONTRACTS } from "./chain";
import { publicClient, walletClient } from "./client";
import { CURVE } from "../curve";
import { capCurveBuyInput, minimumOutput, transactionAmount } from "./trade-safety";

const toWei = transactionAmount;

async function curveMinimum(curve: Address, amount: bigint, side: "buy" | "sell") {
  const pc = publicClient();
  const [reserves, protocol, creator] = await Promise.all([
    pc.readContract({ address: curve, abi: bondingCurveAbi, functionName: "getReserves" }),
    pc.readContract({ address: curve, abi: bondingCurveAbi, functionName: "protocolFeeBps" }),
    pc.readContract({ address: curve, abi: bondingCurveAbi, functionName: "creatorFeeBps" }),
  ]);
  const [vToken, vBase, remaining] = reserves;
  const fees = protocol + creator;
  if (fees >= 10_000n) throw new Error("Curve fees are invalid");
  const net = side === "buy" ? amount - (amount * fees) / 10_000n : amount;
  const quoted = await pc.readContract({
    address: curve,
    abi: bondingCurveAbi,
    functionName: "getAmountOut",
    args: [net, side === "buy" ? vBase : vToken, side === "buy" ? vToken : vBase],
  });
  const output =
    side === "buy" ? (quoted > remaining ? remaining : quoted) : quoted - (quoted * fees) / 10_000n;
  return minimumOutput(output, Math.round(CURVE.slippage * 10_000));
}

async function confirm(hash: Hash) {
  const r = await publicClient().waitForTransactionReceipt({ hash });
  if (r.status !== "success") throw new Error("Transaction reverted");
  return hash;
}

async function ensureAllowance(account: Address, token: Address, spender: Address, amount: bigint) {
  const pc = publicClient();
  const cur = (await pc.readContract({
    address: token,
    abi: launchTokenAbi,
    functionName: "allowance",
    args: [account, spender],
  })) as bigint;
  if (cur >= amount) return;
  const w = await walletClient(account);
  await confirm(
    await w.writeContract({
      address: token,
      abi: launchTokenAbi,
      functionName: "approve",
      args: [spender, amount],
    }),
  );
}

/** Anti-bot pre-check so users get a clear message instead of a reverted tx. */
export async function antiBotCheck(account: Address, baseIn: number) {
  try {
    return (await publicClient().readContract({
      address: CONTRACTS.antiBot,
      abi: antiBotAbi,
      functionName: "check",
      args: [account, parseEther(String(baseIn))],
    })) as boolean;
  } catch {
    return true; // unreadable → let the curve contract decide
  }
}

export async function buyOnchain(
  account: Address,
  curve: Address,
  baseIn: number | string,
  _expectedTokens: number,
) {
  const requested = toWei(baseIn);
  const pc = publicClient();
  const [reserves, protocol, creator] = await Promise.all([
    pc.readContract({ address: curve, abi: bondingCurveAbi, functionName: "getReserves" }),
    pc.readContract({ address: curve, abi: bondingCurveAbi, functionName: "protocolFeeBps" }),
    pc.readContract({ address: curve, abi: bondingCurveAbi, functionName: "creatorFeeBps" }),
  ]);
  const [vToken, vBase, remaining] = reserves;
  const fees = protocol + creator;
  const cappedBuy = capCurveBuyInput(requested, vBase, vToken, remaining, Number(fees));
  const net = cappedBuy.amount - (cappedBuy.amount * fees) / 10_000n;
  const quoted = await pc.readContract({
    address: curve,
    abi: bondingCurveAbi,
    functionName: "getAmountOut",
    args: [net, vBase, vToken],
  });
  if (cappedBuy.capped && quoted < remaining)
    throw new Error("Curve changed while quoting; refresh the page and try again");
  const output = quoted > remaining ? remaining : quoted;
  const minimum = minimumOutput(output, Math.round(CURVE.slippage * 10_000));
  const w = await walletClient(account);
  return confirm(
    await w.writeContract({
      address: curve,
      abi: bondingCurveAbi,
      functionName: "buy",
      args: [minimum],
      value: cappedBuy.amount,
    }),
  );
}

export async function sellOnchain(
  account: Address,
  token: Address,
  curve: Address,
  tokensIn: number | string,
  _expectedBase: number,
) {
  const amount = toWei(tokensIn);
  await ensureAllowance(account, token, curve, amount);
  const minimum = await curveMinimum(curve, amount, "sell");
  const w = await walletClient(account);
  return confirm(
    await w.writeContract({
      address: curve,
      abi: bondingCurveAbi,
      functionName: "sell",
      args: [amount, minimum],
    }),
  );
}

export async function creationFee() {
  return (await publicClient().readContract({
    address: CONTRACTS.factory,
    abi: factoryAbi,
    functionName: "creationFee",
  })) as bigint;
}

/** Launches a token through LaunchpadFactory; returns the tx hash and the new token/curve addresses. */
export async function createOnchain(
  account: Address,
  p: { name: string; symbol: string },
  onSubmitted?: (hash: Hash) => void,
) {
  const fee = await creationFee();
  const pc = publicClient();
  await pc.simulateContract({
    account,
    address: CONTRACTS.factory,
    abi: factoryAbi,
    functionName: "createToken",
    args: [p.name, p.symbol],
    value: fee,
  });
  const w = await walletClient(account);
  const hash = await w.writeContract({
    address: CONTRACTS.factory,
    abi: factoryAbi,
    functionName: "createToken",
    args: [p.name, p.symbol],
    value: fee,
  });
  onSubmitted?.(hash);
  await confirm(hash);
  const receipt = await pc.getTransactionReceipt({ hash });
  const launch = parseEventLogs({
    abi: factoryAbi,
    logs: receipt.logs,
    eventName: "TokenLaunched",
  }).find((l) => l.address.toLowerCase() === CONTRACTS.factory.toLowerCase());
  if (!launch)
    throw new Error(
      "Launch confirmed but token event could not be found — check the transaction explorer",
    );
  return { hash, token: launch.args.token, curve: launch.args.curve };
}

export async function tokenBalance(account: Address, token: Address | null) {
  const pc = publicClient();
  if (!token) return pc.getBalance({ address: account });
  return (await pc.readContract({
    address: token,
    abi: launchTokenAbi,
    functionName: "balanceOf",
    args: [account],
  })) as bigint;
}

// ---------------- Referral ----------------

export async function referralInfo(user: Address) {
  const [referrer, earned, referred] = (await publicClient().readContract({
    address: CONTRACTS.referral,
    abi: referralAbi,
    functionName: "getReferralInfo",
    args: [user],
  })) as readonly [Address, bigint, bigint];
  return {
    referrer: referrer === zeroAddress ? null : referrer,
    earned,
    referred: Number(referred),
  };
}

export async function registerReferral(account: Address, referrer: Address) {
  const w = await walletClient(account);
  return confirm(
    await w.writeContract({
      address: CONTRACTS.referral,
      abi: referralAbi,
      functionName: "registerReferral",
      args: [referrer],
    }),
  );
}

// ---------------- FeeManager (admin) ----------------

export type FeeManagerState = {
  owner: Address;
  treasury: Address;
  team: Address;
  marketing: Address;
  treasuryShare: number;
  teamShare: number;
  marketingShare: number;
  paused: boolean;
  balance: bigint;
};

export async function feeManagerState(): Promise<FeeManagerState> {
  const pc = publicClient();
  const [owner, treasury, team, marketing, tShare, teamShare, mShare, paused, balance] =
    await Promise.all([
      pc.readContract({ address: CONTRACTS.feeManager, abi: feeManagerAbi, functionName: "owner" }),
      pc.readContract({
        address: CONTRACTS.feeManager,
        abi: feeManagerAbi,
        functionName: "treasury",
      }),
      pc.readContract({
        address: CONTRACTS.feeManager,
        abi: feeManagerAbi,
        functionName: "teamWallet",
      }),
      pc.readContract({
        address: CONTRACTS.feeManager,
        abi: feeManagerAbi,
        functionName: "marketingWallet",
      }),
      pc.readContract({
        address: CONTRACTS.feeManager,
        abi: feeManagerAbi,
        functionName: "treasuryShare",
      }),
      pc.readContract({
        address: CONTRACTS.feeManager,
        abi: feeManagerAbi,
        functionName: "teamShare",
      }),
      pc.readContract({
        address: CONTRACTS.feeManager,
        abi: feeManagerAbi,
        functionName: "marketingShare",
      }),
      pc.readContract({
        address: CONTRACTS.feeManager,
        abi: feeManagerAbi,
        functionName: "paused",
      }),
      pc.getBalance({ address: CONTRACTS.feeManager }),
    ]);
  return {
    owner: owner as Address,
    treasury: treasury as Address,
    team: team as Address,
    marketing: marketing as Address,
    treasuryShare: Number(tShare),
    teamShare: Number(teamShare),
    marketingShare: Number(mShare),
    paused: paused as boolean,
    balance,
  };
}

export async function isAuthorizedCollector(account: Address) {
  return (await publicClient().readContract({
    address: CONTRACTS.feeManager,
    abi: feeManagerAbi,
    functionName: "isAuthorizedCollector",
    args: [account],
  })) as boolean;
}

async function feeManagerWrite(
  account: Address,
  functionName:
    | "setWallets"
    | "setShares"
    | "setCollector"
    | "pause"
    | "unpause"
    | "distributeETH"
    | "distributeToken"
    | "emergencyWithdrawETH"
    | "emergencyWithdrawToken",
  args: readonly unknown[] = [],
) {
  const w = await walletClient(account);
  return confirm(
    await w.writeContract({
      address: CONTRACTS.feeManager,
      abi: feeManagerAbi,
      functionName,
      args,
    } as never),
  );
}

export const feeManagerSetWallets = (
  account: Address,
  treasury: Address,
  team: Address,
  marketing: Address,
) => feeManagerWrite(account, "setWallets", [treasury, team, marketing]);
export const feeManagerSetShares = (
  account: Address,
  treasury: bigint,
  team: bigint,
  marketing: bigint,
) => feeManagerWrite(account, "setShares", [treasury, team, marketing]);
export const feeManagerSetCollector = (account: Address, collector: Address, status: boolean) =>
  feeManagerWrite(account, "setCollector", [collector, status]);
export const feeManagerPause = (account: Address) => feeManagerWrite(account, "pause");
export const feeManagerUnpause = (account: Address) => feeManagerWrite(account, "unpause");
export const feeManagerDistributeETH = (account: Address) =>
  feeManagerWrite(account, "distributeETH");
export const feeManagerDistributeToken = (account: Address, token: Address) =>
  feeManagerWrite(account, "distributeToken", [token]);
export const feeManagerEmergencyETH = (account: Address) =>
  feeManagerWrite(account, "emergencyWithdrawETH");
export const feeManagerEmergencyToken = (account: Address, token: Address) =>
  feeManagerWrite(account, "emergencyWithdrawToken", [token]);

/** Short, user-readable message from a wallet/contract error. */
export function walletError(e: unknown) {
  const m =
    (e as { shortMessage?: string; message?: string }).shortMessage ??
    (e as Error).message ??
    "Transaction failed";
  if (/rejected|denied/i.test(m)) return "Transaction rejected in wallet";
  if (/insufficient funds/i.test(m)) return "Not enough zkLTC for this transaction";
  if (/slippage|min.*out|INSUFFICIENT_OUTPUT/i.test(m)) return "Price moved too much — try again";
  return m.length > 140 ? m.slice(0, 140) + "…" : m;
}
