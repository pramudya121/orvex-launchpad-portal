import { describe, expect, it } from "vitest";
import { privateKeyToAccount } from "viem/accounts";
import {
  isWalletProofFresh,
  verifyWalletProof,
  walletAuthorizationMessage,
  type WalletProof,
} from "@/lib/wallet-proof";

const account = privateKeyToAccount(`0x${"11".repeat(32)}`);
const origin = "https://orvex.example";

async function signedProof(issuedAt: number): Promise<WalletProof> {
  return {
    wallet: account.address.toLowerCase(),
    origin,
    issuedAt,
    signature: await account.signMessage({
      message: walletAuthorizationMessage(account.address, origin, issuedAt),
    }),
  };
}

describe("Faucet wallet authorization", () => {
  it("accepts a fresh signature for the same wallet and site", async () => {
    const now = Date.now();
    await expect(verifyWalletProof(account.address, await signedProof(now), origin, now)).resolves.toBe(true);
  });

  it("rejects a signature for another wallet or site", async () => {
    const now = Date.now();
    const proof = await signedProof(now);
    await expect(verifyWalletProof(`0x${"22".repeat(20)}`, proof, origin, now)).resolves.toBe(false);
    await expect(verifyWalletProof(account.address, proof, "https://other.example", now)).resolves.toBe(false);
  });

  it("rejects expired and future-dated signatures", async () => {
    const now = Date.now();
    const expired = await signedProof(now - 5 * 60_000 - 1);
    const future = await signedProof(now + 30_001);
    await expect(verifyWalletProof(account.address, expired, origin, now)).resolves.toBe(false);
    await expect(verifyWalletProof(account.address, future, origin, now)).resolves.toBe(false);
    expect(isWalletProofFresh(expired, account.address, now)).toBe(false);
  });
});