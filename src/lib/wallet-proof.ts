import { getAddress, isAddress, verifyMessage, type Hex } from "viem";

export const WALLET_PROOF_MAX_AGE_MS = 5 * 60_000;
const MAX_CLOCK_SKEW_MS = 30_000;

export type WalletProof = {
  wallet: string;
  origin: string;
  issuedAt: number;
  signature: string;
};

export function walletAuthorizationMessage(wallet: string, origin: string, issuedAt: number) {
  return [
    "ORVEX Faucet wallet authorization",
    `Domain: ${origin}`,
    `Address: ${wallet.toLowerCase()}`,
    `Issued At: ${new Date(issuedAt).toISOString()}`,
  ].join("\n");
}

export function isWalletProofFresh(proof: WalletProof | null, wallet: string, now = Date.now()) {
  if (!proof || !isAddress(wallet) || proof.wallet.toLowerCase() !== wallet.toLowerCase()) return false;
  return Number.isSafeInteger(proof.issuedAt) &&
    proof.issuedAt <= now + MAX_CLOCK_SKEW_MS &&
    now - proof.issuedAt <= WALLET_PROOF_MAX_AGE_MS &&
    typeof proof.origin === "string" && typeof proof.signature === "string";
}

export async function verifyWalletProof(
  wallet: string,
  candidate: unknown,
  expectedOrigin: string,
  now = Date.now(),
) {
  if (!isAddress(wallet) || !candidate || typeof candidate !== "object") return false;
  const proof = candidate as Partial<WalletProof>;
  if (
    typeof proof.wallet !== "string" ||
    typeof proof.origin !== "string" ||
    typeof proof.issuedAt !== "number" ||
    typeof proof.signature !== "string" ||
    proof.wallet.toLowerCase() !== wallet.toLowerCase() ||
    proof.origin !== expectedOrigin ||
    !Number.isSafeInteger(proof.issuedAt) ||
    proof.issuedAt > now + MAX_CLOCK_SKEW_MS ||
    now - proof.issuedAt > WALLET_PROOF_MAX_AGE_MS ||
    !/^0x[\da-fA-F]{130}$/.test(proof.signature)
  ) return false;

  try {
    return await verifyMessage({
      address: getAddress(wallet),
      message: walletAuthorizationMessage(wallet, proof.origin, proof.issuedAt),
      signature: proof.signature as Hex,
    });
  } catch {
    return false;
  }
}