# solana-agent-plugin-swap-safety

A **read-only** [Solana Agent Kit](https://github.com/sendaifun/solana-agent-kit) plugin that lets an
agent **check a swap before it signs it**. Given a token pair and amount, it fetches a Jupiter route
quote and returns the price impact, a **recommended slippage** (bps), the resulting **minimum output
amount**, and a verdict — `OK` / `CAUTION` / `HIGH_RISK` — with human-readable reasons.

No private key, no signing, no funds moved — it only *quotes and analyzes*. Use it as a guardrail in
front of any swap action so the agent can refuse, resize, or tighten the slippage on a dangerous trade.

## Why

LLM agents happily execute swaps with whatever (often default, often loose) slippage they're given.
On thin-liquidity or multi-hop routes that is exactly how an agent gets **sandwiched** or fills far
from the quote. The defense is a *tight, bounded* slippage plus an explicit `minOutAmount` — which
caps how much value a sandwich attacker can extract around the fill. This skill computes both, and
flags swaps that are too risky to send at all.

## Install

```bash
npm install solana-agent-plugin-swap-safety
# peer dependency:
npm install solana-agent-kit
```

## Usage

```ts
import { SolanaAgentKit } from "solana-agent-kit";
import SwapSafetyPlugin from "solana-agent-plugin-swap-safety";

const agent = new SolanaAgentKit(wallet, rpcUrl, {}).use(SwapSafetyPlugin);

// Via the agent action (LLM tool-call), or directly:
const report = await agent.methods.analyzeSwapSafety(agent, {
  inputMint: "So11111111111111111111111111111111111111112", // SOL
  outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v", // USDC
  amount: "1000000000", // 1 SOL, in lamports
});

if (report.verdict === "HIGH_RISK") {
  // refuse, or split the order
} else {
  // proceed using report.recommendedSlippageBps and report.minOutAmount
}
```

The action is exposed to the LLM as `ANALYZE_SWAP_SAFETY`.

## Output

```ts
{
  inputMint, outputMint, inAmount, outAmount,
  dexes: string[],              // DEX labels used by the route
  priceImpactPct: number,       // percent
  routeHops: number,
  recommendedSlippageBps: number,
  minOutAmount: string,         // base units, at the recommended slippage
  verdict: "OK" | "CAUTION" | "HIGH_RISK",
  reasons: string[],
}
```

## How the recommendation is built

`recommendedSlippageBps` is the sum of three additive buffers, then clamped to `[minSlippageBps, maxSlippageBps]`:

| Buffer | Default | Rationale |
|---|---|---|
| Base | 20 bps | price moves between quote and landing |
| Per extra hop | 10 bps × (hops − 1) | multi-hop routes compound variance + widen the MEV surface |
| Price-impact-scaled | ⌈impact% × 30⌉ bps | thinner pools drift more between quote and execution |

`minOutAmount = outAmount × (1 − slippage)`, computed in integer base units (BigInt) to avoid precision loss.

Verdict thresholds (configurable): `HIGH_RISK` at price impact ≥ 5%, `CAUTION` at ≥ 1% (or routes with ≥ 3 hops).

## Configuration

Pass `options` per call to override thresholds/clamps:

```ts
analyzeSwapSafety(agent, { inputMint, outputMint, amount, options: {
  highRiskImpactPct: 3, cautionImpactPct: 0.5, minSlippageBps: 30, maxSlippageBps: 300,
}});
```

The Jupiter quote endpoint can be overridden via `agent.config.OTHER_API_KEYS.JUPITER_QUOTE_URL`.

## Develop

```bash
npm test        # runs the pure-logic unit tests (node --test, no network)
npm run build   # tsup -> dist (cjs + esm + d.ts)
node --experimental-strip-types examples/basic.ts   # live demo (needs network)
```

## License

MIT
