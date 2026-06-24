import type { Plugin, SolanaAgentKit } from "solana-agent-kit";
import analyzeSwapSafetyAction from "./actions/swapSafety";
import { analyzeSwapSafety, assessSwapSafety } from "./tools/swapSafety";

/**
 * Swap-safety plugin for the Solana Agent Kit.
 *
 * Exposes a read-only "analyze swap safety" skill: given a token pair and amount it fetches a
 * Jupiter route quote and returns the price impact, a recommended slippage / minimum-out, and a
 * verdict (OK / CAUTION / HIGH_RISK) so an agent can refuse or guard a dangerous swap before signing.
 */
const SwapSafetyPlugin = {
  name: "swap-safety",
  methods: {
    analyzeSwapSafety,
    assessSwapSafety,
  },
  actions: [analyzeSwapSafetyAction],
  initialize(agent: SolanaAgentKit): void {
    // No async setup required: the skill is read-only (Jupiter quote fetch + pure analysis).
    void agent;
  },
} satisfies Plugin;

export default SwapSafetyPlugin;

export { analyzeSwapSafety, assessSwapSafety } from "./tools/swapSafety";
export type {
  SwapSafetyAssessment,
  SwapSafetyVerdict,
  SwapSafetyOptions,
  NormalizedQuote,
  AnalyzeSwapSafetyParams,
  AnalyzeSwapSafetyResult,
} from "./tools/swapSafety";
