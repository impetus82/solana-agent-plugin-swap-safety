import test from "node:test";
import assert from "node:assert/strict";
import { assessSwapSafety } from "../src/tools/swapSafety.ts";

const minOut = (out: string, bps: number) =>
  ((BigInt(out) * BigInt(10_000 - bps)) / 10_000n).toString();

test("low impact, single hop -> OK with a tight, bounded slippage", () => {
  const a = assessSwapSafety({
    inAmount: "1000000000",
    outAmount: "170000000",
    priceImpactPct: 0.08,
    routeHops: 1,
  });
  assert.equal(a.verdict, "OK");
  assert.ok(a.recommendedSlippageBps >= 20 && a.recommendedSlippageBps <= 50, "tight slippage");
  assert.equal(a.minOutAmount, minOut("170000000", a.recommendedSlippageBps), "minOut math");
});

test("moderate impact, 2 hops -> CAUTION and wider slippage than the easy case", () => {
  const easy = assessSwapSafety({ inAmount: "1", outAmount: "1000", priceImpactPct: 0.05, routeHops: 1 });
  const a = assessSwapSafety({ inAmount: "1", outAmount: "1000", priceImpactPct: 2, routeHops: 2 });
  assert.equal(a.verdict, "CAUTION");
  assert.ok(a.recommendedSlippageBps > easy.recommendedSlippageBps, "monotonic in impact + hops");
});

test("high impact -> HIGH_RISK", () => {
  const a = assessSwapSafety({ inAmount: "1", outAmount: "1000", priceImpactPct: 8, routeHops: 1 });
  assert.equal(a.verdict, "HIGH_RISK");
  assert.ok(a.reasons.some((r) => r.includes("thin liquidity")));
});

test("3+ hops bumps an otherwise-OK swap to CAUTION", () => {
  const a = assessSwapSafety({ inAmount: "1", outAmount: "1000", priceImpactPct: 0.01, routeHops: 3 });
  assert.equal(a.verdict, "CAUTION");
  assert.ok(a.reasons.some((r) => r.includes("hops")));
});

test("recommended slippage is clamped to maxSlippageBps", () => {
  const a = assessSwapSafety({ inAmount: "1", outAmount: "1000", priceImpactPct: 99, routeHops: 9 });
  assert.equal(a.recommendedSlippageBps, 500, "default cap 500 bps");
});

test("custom thresholds are respected", () => {
  const a = assessSwapSafety(
    { inAmount: "1", outAmount: "1000", priceImpactPct: 0.5, routeHops: 1 },
    { cautionImpactPct: 0.2, maxSlippageBps: 100 },
  );
  assert.equal(a.verdict, "CAUTION"); // 0.5% >= custom 0.2%
});

test("malformed outAmount degrades safely to minOut 0", () => {
  const a = assessSwapSafety({ inAmount: "1", outAmount: "not-a-number", priceImpactPct: 0.1, routeHops: 1 });
  assert.equal(a.minOutAmount, "0");
});
