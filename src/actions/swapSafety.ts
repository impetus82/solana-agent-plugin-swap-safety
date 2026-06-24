import { z } from "zod";
import type { Action, SolanaAgentKit } from "solana-agent-kit";
import { analyzeSwapSafety } from "../tools/swapSafety";

const analyzeSwapSafetyAction: Action = {
  name: "ANALYZE_SWAP_SAFETY",
  similes: [
    "check swap slippage",
    "analyze price impact of a swap",
    "is this swap safe",
    "recommend slippage for a swap",
    "swap safety check",
    "guard a swap against sandwiching",
  ],
  description:
    "Analyze the safety of a token swap on Solana BEFORE executing it. Fetches a Jupiter route quote " +
    "(read-only — no signing, no funds moved) and returns the price impact, a recommended slippage " +
    "tolerance in bps, the resulting minimum output amount, and a verdict (OK / CAUTION / HIGH_RISK) " +
    "with reasons. Use this to protect the agent from thin-liquidity, high-impact, or sandwich-prone swaps.",
  examples: [
    [
      {
        input: {
          inputMint: "So11111111111111111111111111111111111111112",
          outputMint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
          amount: "1000000000",
        },
        output: {
          status: "success",
          verdict: "OK",
          priceImpactPct: 0.08,
          routeHops: 1,
          recommendedSlippageBps: 23,
          minOutAmount: "169609000",
        },
        explanation:
          "Quotes selling 1 SOL for USDC. Low impact and a single hop, so it recommends a tight ~23 bps slippage and an explicit min-out to cap sandwich downside.",
      },
    ],
  ],
  schema: z.object({
    inputMint: z.string().describe("Mint address of the token being sold"),
    outputMint: z.string().describe("Mint address of the token being bought"),
    amount: z
      .string()
      .describe("Amount of inputMint to sell, in base units (e.g. lamports for SOL)"),
    slippageBps: z
      .number()
      .int()
      .positive()
      .optional()
      .describe("Slippage (bps) to request from Jupiter for the quote; default 50"),
  }),
  handler: async (agent: SolanaAgentKit, input: Record<string, any>) => {
    const result = await analyzeSwapSafety(agent, {
      inputMint: input.inputMint,
      outputMint: input.outputMint,
      amount: input.amount,
      slippageBps: input.slippageBps,
    });
    return { status: "success", ...result };
  },
};

export default analyzeSwapSafetyAction;
