import type { ProviderId } from '@/lib/ai/providers/types';

/** Conversion constants shared by all provider pricing tables. */
/** AI debit conversion: 1 wallet token buys 7 KRW of vendor cost (2026-10-27). Public top-up price stays 10 KRW/token, so every bundle keeps a margin. */
export const KRW_PER_WALLET_TOKEN = 7;
export const USD_TO_KRW = 1400;
export const PER_REQUEST_MAX_OUTPUT_TOKENS = 4096;
export const BYOK_MAX_OUTPUT_TOKENS = 8192;
/** Conservative safety multiplier on character-based input token estimates (BUG-04). */
export const INPUT_ESTIMATE_SAFETY_FACTOR = 1.2;
/**
 * Provider-specific char-to-token upper-bound coefficients for input estimation (BUG-04).
 * - gemini: assumes <= 1 token per char (Hangul baseline).
 * - openai / anthropic: Hangul, Hanja, and emoji can exceed 1 token per char, so these are
 *   conservative provisional hypotheses until measured and tuned from `[ai] input estimate` log ratios.
 */
export const INPUT_TOKENS_PER_CHAR: Record<ProviderId, number> = {
  gemini: 1.0,
  openai: 1.5,
  anthropic: 2.0,
};

export interface VendorPricing { input: number; output: number }

export function walletTokensPerVendorToken(pricing: VendorPricing, kind: 'input' | 'output'): number {
  const usdPerToken = pricing[kind] / 1_000_000;
  const krwPerToken = usdPerToken * USD_TO_KRW;
  return krwPerToken / KRW_PER_WALLET_TOKEN;
}

export function vendorTokensPerWalletToken(pricing: VendorPricing, kind: 'input' | 'output'): number {
  return 1 / walletTokensPerVendorToken(pricing, kind);
}

export interface ComputeMaxOutputTokensInput {
  walletBalance: number;
  pricing: VendorPricing;
}

/** Budget from balance only; actual input and output usage is debited after generation. */
export function computeMaxOutputTokens({ walletBalance, pricing }: ComputeMaxOutputTokensInput): number {
  const outputBudget = Math.floor(Math.max(0, walletBalance) * vendorTokensPerWalletToken(pricing, 'output'));
  return Math.max(0, Math.min(outputBudget, PER_REQUEST_MAX_OUTPUT_TOKENS));
}

/**
 * Character-based input token estimate without an extra vendor API call (BUG-04).
 * Applies the provider-specific coefficient (INPUT_TOKENS_PER_CHAR) and safety multiplier
 * (INPUT_ESTIMATE_SAFETY_FACTOR). Gemini assumes <= 1 token/char for Hangul; OpenAI and Anthropic
 * use higher provisional hypotheses because Hangul/Hanja/emoji can exceed 1 token/char, to be
 * tuned with the actual/estimated ratio from `[ai] input estimate` logs.
 */
export function estimateInputTokens(texts: string[], providerId: ProviderId): number {
  let chars = 0;
  for (const text of texts) {
    chars += text.length;
  }
  if (chars <= 0) return 0;
  return Math.ceil(chars * INPUT_TOKENS_PER_CHAR[providerId] * INPUT_ESTIMATE_SAFETY_FACTOR);
}

export interface ComputeMaxOutputTokensWithInputParams {
  walletBalance: number;
  pricing: VendorPricing;
  estimatedInputTokens: number;
  /** Optional upper cap; defaults to PER_REQUEST_MAX_OUTPUT_TOKENS. */
  cap?: number;
}

/**
 * Budget output tokens from the wallet balance left after deducting the estimated input cost
 * (BUG-04). Reuses the USD -> KRW -> wallet-token conversion and preserves the per-request cap.
 * Returns 0 when the remaining balance cannot fund any output tokens.
 */
export function computeMaxOutputTokensWithInput({
  walletBalance,
  pricing,
  estimatedInputTokens,
  cap = PER_REQUEST_MAX_OUTPUT_TOKENS,
}: ComputeMaxOutputTokensWithInputParams): number {
  const safeBalance = Math.max(0, walletBalance);
  const safeInputTokens = Math.max(0, estimatedInputTokens);
  const estimatedInputWalletCost = safeInputTokens * walletTokensPerVendorToken(pricing, 'input');
  const remainingWalletTokens = safeBalance - estimatedInputWalletCost;
  if (remainingWalletTokens <= 0) return 0;
  const outputBudget = Math.floor(remainingWalletTokens * vendorTokensPerWalletToken(pricing, 'output'));
  return Math.max(0, Math.min(outputBudget, Math.max(0, cap)));
}

export interface ComputeDebitInput {
  pricing: VendorPricing;
  promptTokenCount: number;
  candidatesTokenCount: number;
  /** Reasoning tokens, when separately reported, are billed at the output rate. */
  thoughtsTokenCount?: number | null;
}

/** Charge reported usage in wallet tokens, rounding up to avoid fractional undercharge. */
export function computeDebitAmount({ pricing, promptTokenCount, candidatesTokenCount, thoughtsTokenCount }: ComputeDebitInput): number {
  const billableOutputTokens = candidatesTokenCount + (thoughtsTokenCount ?? 0);
  const inputCost = promptTokenCount * walletTokensPerVendorToken(pricing, 'input');
  const outputCost = billableOutputTokens * walletTokensPerVendorToken(pricing, 'output');
  return Math.max(0, Math.ceil(inputCost + outputCost));
}
