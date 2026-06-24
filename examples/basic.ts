/**
 * Runnable example (requires network — hits the public Jupiter quote API).
 *
 *   node --experimental-strip-types examples/basic.ts
 *
 * No wallet / private key is needed: the skill is read-only.
 */
import { analyzeSwapSafety } from "../src/tools/swapSafety.ts";

// The read-only skill only reads `agent.config`; a minimal stub is enough to run it.
const agent = { config: {} } as any;

const SOL = "So11111111111111111111111111111111111111112";
const USDC = "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v";

const result = await analyzeSwapSafety(agent, {
  inputMint: SOL,
  outputMint: USDC,
  amount: "1000000000", // 1 SOL (lamports)
});

console.log(JSON.stringify(result, null, 2));
console.log(`\nVerdict: ${result.verdict}`);
console.log(`Recommended slippage: ${result.recommendedSlippageBps} bps`);
console.log(`Minimum out (base units): ${result.minOutAmount}`);
