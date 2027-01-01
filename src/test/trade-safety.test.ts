import { describe, expect, it } from "vitest";
import {
  assetKey,
  capCurveBuyInput,
  minimumOutput,
  transactionAmount,
  validateSwapPath,
} from "../lib/web3/trade-safety";

describe("transaction bounds", () => {
  it("keeps 18-decimal amounts exact", () => {
    expect(transactionAmount("123456789.123456789123456789")).toBe(123456789123456789123456789n);
  });
  it("rejects zero, negative, scientific and excessive-precision amounts", () => {
    for (const amount of ["0", "-1", "1e21", "0.0000000000000000001"])
      expect(() => transactionAmount(amount)).toThrow();
  });
  it("protects 1 percent slippage with integer units", () => {
    expect(minimumOutput(1000000000000000001n, 100)).toBe(990000000000000000n);
    expect(() => minimumOutput(1n, 500)).toThrow();
  });
  it("caps a buy at the smallest fee-inclusive amount that reaches remaining supply", () => {
    const virtualBase = 30n * 10n ** 18n;
    const virtualToken = 1_073_000_000n * 10n ** 18n;
    const remaining = 800_000_000n * 10n ** 18n;
    const requested = 10_000n * 10n ** 18n;
    const result = capCurveBuyInput(requested, virtualBase, virtualToken, remaining, 100);
    const net = (result.amount * 9_900n) / 10_000n;
    const output = (net * virtualToken) / (virtualBase + net);

    expect(result.capped).toBe(true);
    expect(result.amount).toBeLessThan(requested);
    expect(output).toBeGreaterThanOrEqual(remaining);
    const previousNet = ((result.amount - 1n) * 9_900n) / 10_000n;
    expect((previousNet * virtualToken) / (virtualBase + previousNet)).toBeLessThan(remaining);
  });
  it("keeps the requested amount when it does not exceed remaining supply", () => {
    const requested = 1n * 10n ** 18n;
    expect(
      capCurveBuyInput(
        requested,
        30n * 10n ** 18n,
        1_073_000_000n * 10n ** 18n,
        800_000_000n * 10n ** 18n,
        100,
      ),
    ).toEqual({ amount: requested, capped: false });
  });
  it("identifies same-symbol assets by address and rejects mismatched routes", () => {
    const a = "0x0000000000000000000000000000000000000001";
    const b = "0x0000000000000000000000000000000000000002";
    expect(assetKey(a)).not.toBe(assetKey(b));
    expect(() => validateSwapPath(null, b, a, [a, b])).not.toThrow();
    expect(() => validateSwapPath(null, b, a, [b, a])).toThrow();
  });
});
