import type { SolanaAgentKit } from "solana-agent-kit";

/** Safety verdict for a proposed swap. */
export type SwapSafetyVerdict = "OK" | "CAUTION" | "HIGH_RISK";

/** Minimal, source-agnostic view of a swap quote needed to assess safety. */
export interface NormalizedQuote {
  /** Input amount in the input token's base units. */
  inAmount: string;
  /** Expected output amount in the output token's base units. */
  outAmount: string;
  /** Price impact of the swap, as a PERCENT (e.g. `0.42` means 0.42%). */
  priceImpactPct: number;
  /** Number of hops in the route (1 = direct). */
  routeHops: number;
}

export interface SwapSafetyOptions {
  /** Price impact (percent) at/above which a swap is flagged HIGH_RISK. Default 5. */
  highRiskImpactPct?: number;
  /** Price impact (percent) at/above which a swap is flagged CAUTION. Default 1. */
  cautionImpactPct?: number;
  /** Hard floor for the recommended slippage, in bps. Default 20 (0.20%). */
  minSlippageBps?: number;
  /** Hard cap for the recommended slippage, in bps. Default 500 (5%). */
  maxSlippageBps?: number;
}

export interface SwapSafetyAssessment {
  priceImpactPct: number;
  routeHops: number;
  /** Slippage tolerance (bps) recommended to bound execution drift / MEV downside. */
  recommendedSlippageBps: number;
  /** Minimum acceptable output at the recommended slippage, in base units. */
  minOutAmount: string;
  verdict: SwapSafetyVerdict;
  reasons: string[];
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Pure, dependency-free assessment of a swap quote's safety.
 *
 * The recommended slippage is the sum of three additive buffers, then clamped:
 *  - a base execution-variance buffer (price moves between quote and landing),
 *  - a per-extra-hop buffer (multi-hop routes compound variance and widen the MEV surface),
 *  - a price-impact-scaled buffer (thinner pools drift more between quote and execution).
 *
 * A tight, *bounded* slippage + an explicit `minOutAmount` is the primary defense against
 * sandwiching: it caps how much value an attacker can extract by moving the price around the fill.
 */
export function assessSwapSafety(
  quote: NormalizedQuote,
  options: SwapSafetyOptions = {},
): SwapSafetyAssessment {
  const highRisk = options.highRiskImpactPct ?? 5;
  const caution = options.cautionImpactPct ?? 1;
  const minBps = options.minSlippageBps ?? 20;
  const maxBps = options.maxSlippageBps ?? 500;

  const impact = Number.isFinite(quote.priceImpactPct) ? Math.abs(quote.priceImpactPct) : 0;
  const hops = Math.max(1, Math.floor(quote.routeHops || 1));

  const BASE_BPS = 20; // 0.20% execution-variance floor
  const PER_HOP_BPS = 10; // each extra hop adds variance + MEV surface
  const impactBuffer = Math.ceil(impact * 30); // e.g. 1% impact -> +30 bps

  const recommendedSlippageBps = clamp(
    Math.round(BASE_BPS + PER_HOP_BPS * (hops - 1) + impactBuffer),
    minBps,
    maxBps,
  );

  // minOut = outAmount * (1 - slippage), computed in integer base units to avoid precision loss.
  let minOutAmount = "0";
  try {
    const out = BigInt(quote.outAmount);
    minOutAmount = ((out * BigInt(10_000 - recommendedSlippageBps)) / 10_000n).toString();
  } catch {
    minOutAmount = "0";
  }

  const reasons: string[] = [];
  let verdict: SwapSafetyVerdict = "OK";

  if (impact >= highRisk) {
    verdict = "HIGH_RISK";
    reasons.push(
      `Price impact ${impact.toFixed(2)}% >= ${highRisk}% — likely thin liquidity; the swap can be sandwiched or fill far from quote.`,
    );
  } else if (impact >= caution) {
    verdict = "CAUTION";
    reasons.push(
      `Price impact ${impact.toFixed(2)}% >= ${caution}% — consider sizing down or splitting the order to reduce impact.`,
    );
  } else {
    reasons.push(`Price impact ${impact.toFixed(2)}% is low.`);
  }

  if (hops >= 3) {
    reasons.push(
      `Route uses ${hops} hops — more execution variance and a wider MEV surface; the per-hop slippage buffer accounts for this.`,
    );
    if (verdict === "OK") verdict = "CAUTION";
  }

  reasons.push(
    `Set slippage to ${recommendedSlippageBps} bps (min out ${minOutAmount}) to bound the downside.`,
  );

  return {
    priceImpactPct: impact,
    routeHops: hops,
    recommendedSlippageBps,
    minOutAmount,
    verdict,
    reasons,
  };
}

export interface AnalyzeSwapSafetyParams {
  /** Mint address of the token being sold. */
  inputMint: string;
  /** Mint address of the token being bought. */
  outputMint: string;
  /** Amount of `inputMint` to sell, in base units (e.g. lamports for SOL). */
  amount: string;
  /** Slippage (bps) to request from Jupiter for the quote itself. Default 50. */
  slippageBps?: number;
  /** Overrides for the safety thresholds / clamps. */
  options?: SwapSafetyOptions;
}

export interface AnalyzeSwapSafetyResult extends SwapSafetyAssessment {
  inputMint: string;
  outputMint: string;
  inAmount: string;
  outAmount: string;
  /** DEX labels used by the route, in order. */
  dexes: string[];
}

const DEFAULT_JUPITER_QUOTE_URL = "https://quote-api.jup.ag/v6/quote";

interface JupiterQuoteResponse {
  inAmount: string;
  outAmount: string;
  priceImpactPct: string;
  routePlan?: Array<{ swapInfo?: { label?: string } }>;
}

/**
 * Read-only swap-safety tool: fetches a Jupiter route quote (no signing, no funds moved) and
 * returns price impact, a recommended slippage / minimum-out, and a safety verdict.
 *
 * The Jupiter quote endpoint can be overridden via `agent.config.OTHER_API_KEYS.JUPITER_QUOTE_URL`.
 */
export async function analyzeSwapSafety(
  agent: SolanaAgentKit,
  params: AnalyzeSwapSafetyParams,
): Promise<AnalyzeSwapSafetyResult> {
  const { inputMint, outputMint, amount } = params;
  const slippageBps = params.slippageBps ?? 50;
  const baseUrl =
    agent?.config?.OTHER_API_KEYS?.JUPITER_QUOTE_URL ?? DEFAULT_JUPITER_QUOTE_URL;

  const url =
    `${baseUrl}?inputMint=${inputMint}&outputMint=${outputMint}` +
    `&amount=${amount}&slippageBps=${slippageBps}`;

  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`Jupiter quote failed (${res.status}): ${body}`);
  }
  const q = (await res.json()) as JupiterQuoteResponse;

  const routePlan = q.routePlan ?? [];
  const dexes = routePlan.map((r) => r.swapInfo?.label ?? "unknown");
  // Jupiter returns `priceImpactPct` as a decimal fraction ("0.0042" = 0.42%); convert to percent.
  const priceImpactPct = Math.abs(parseFloat(q.priceImpactPct ?? "0")) * 100;

  const assessment = assessSwapSafety(
    {
      inAmount: q.inAmount,
      outAmount: q.outAmount,
      priceImpactPct,
      routeHops: routePlan.length || 1,
    },
    params.options,
  );

  return {
    inputMint,
    outputMint,
    inAmount: q.inAmount,
    outAmount: q.outAmount,
    dexes,
    ...assessment,
  };
}
