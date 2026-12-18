import { describe, expect, it } from 'vitest';
import {
  INPUT_ESTIMATE_SAFETY_FACTOR,
  INPUT_TOKENS_PER_CHAR,
  PER_REQUEST_MAX_OUTPUT_TOKENS,
  computeMaxOutputTokens,
  computeMaxOutputTokensWithInput,
  estimateInputTokens,
  walletTokensPerVendorToken,
} from '@/lib/ai/cost';
import { GEMINI_PRICING_USD_PER_MILLION } from '@/lib/ai/providers/gemini/cost';
import { OPENAI_PRICING_USD_PER_MILLION } from '@/lib/ai/providers/openai/cost';
import { ANTHROPIC_PRICING_USD_PER_MILLION } from '@/lib/ai/providers/anthropic/cost';

const geminiPricing = GEMINI_PRICING_USD_PER_MILLION['gemini-3.5-flash'];

describe('estimateInputTokens (BUG-04)', () => {
  it('exports the safety multiplier and provider-specific char-to-token coefficients', () => {
    expect(INPUT_ESTIMATE_SAFETY_FACTOR).toBe(1.2);
    expect(INPUT_TOKENS_PER_CHAR).toEqual({ gemini: 1.0, openai: 1.5, anthropic: 2.0 });
  });

  it('returns positive zero for empty input across all providers', () => {
    for (const providerId of ['gemini', 'openai', 'anthropic'] as const) {
      expect(estimateInputTokens([], providerId)).toBe(0);
      expect(estimateInputTokens([''], providerId)).toBe(0);
      expect(estimateInputTokens(['', ''], providerId)).toBe(0);
      expect(Object.is(estimateInputTokens([], providerId), -0)).toBe(false);
    }
  });

  it('estimates Korean text for gemini at ceil(chars * 1.0 * 1.2)', () => {
    expect(estimateInputTokens(['안녕하세요'], 'gemini')).toBe(
      Math.ceil(5 * INPUT_TOKENS_PER_CHAR.gemini * INPUT_ESTIMATE_SAFETY_FACTOR),
    );
    expect(estimateInputTokens(['가나다라'], 'gemini')).toBe(
      Math.ceil(4 * INPUT_TOKENS_PER_CHAR.gemini * INPUT_ESTIMATE_SAFETY_FACTOR),
    );
  });

  it('scales estimates by provider coefficient (anthropic > openai > gemini) for the same text', () => {
    const sample = ['웹소설 프롬프트 한글·漢字·🔥'];
    const chars = sample[0].length;
    const gemini = estimateInputTokens(sample, 'gemini');
    const openai = estimateInputTokens(sample, 'openai');
    const anthropic = estimateInputTokens(sample, 'anthropic');

    expect(gemini).toBe(Math.ceil(chars * INPUT_TOKENS_PER_CHAR.gemini * INPUT_ESTIMATE_SAFETY_FACTOR));
    expect(openai).toBe(Math.ceil(chars * INPUT_TOKENS_PER_CHAR.openai * INPUT_ESTIMATE_SAFETY_FACTOR));
    expect(anthropic).toBe(Math.ceil(chars * INPUT_TOKENS_PER_CHAR.anthropic * INPUT_ESTIMATE_SAFETY_FACTOR));
    expect(anthropic).toBeGreaterThan(openai);
    expect(openai).toBeGreaterThan(gemini);
  });

  it('conservatively overestimates English text at ceil(chars * coeff * 1.2)', () => {
    const english = 'The quick brown fox jumps over the lazy dog.';
    expect(estimateInputTokens([english], 'gemini')).toBe(
      Math.ceil(english.length * INPUT_TOKENS_PER_CHAR.gemini * INPUT_ESTIMATE_SAFETY_FACTOR),
    );
  });

  it('sums character lengths across multiple prompt sections before applying coefficient and safety factor', () => {
    const parts = ['시스템 지시문', '본문 내용입니다.', 'User message'];
    const totalChars = parts.reduce((sum, part) => sum + part.length, 0);
    expect(estimateInputTokens(parts, 'gemini')).toBe(
      Math.ceil(totalChars * INPUT_TOKENS_PER_CHAR.gemini * INPUT_ESTIMATE_SAFETY_FACTOR),
    );
    expect(estimateInputTokens(parts, 'openai')).toBe(
      Math.ceil(totalChars * INPUT_TOKENS_PER_CHAR.openai * INPUT_ESTIMATE_SAFETY_FACTOR),
    );
    expect(estimateInputTokens(parts, 'anthropic')).toBe(
      Math.ceil(totalChars * INPUT_TOKENS_PER_CHAR.anthropic * INPUT_ESTIMATE_SAFETY_FACTOR),
    );
  });
});

describe('computeMaxOutputTokensWithInput (BUG-04)', () => {
  it('preserves PER_REQUEST_MAX_OUTPUT_TOKENS (4096) when remaining balance is sufficient', () => {
    const cap = computeMaxOutputTokensWithInput({
      walletBalance: 1000,
      pricing: geminiPricing,
      estimatedInputTokens: 5_000,
    });
    expect(cap).toBe(PER_REQUEST_MAX_OUTPUT_TOKENS);
    expect(cap).toBe(4096);
  });

  it('honors a smaller explicit cap when provided', () => {
    const cap = computeMaxOutputTokensWithInput({
      walletBalance: 1000,
      pricing: geminiPricing,
      estimatedInputTokens: 100,
      cap: 1024,
    });
    expect(cap).toBe(1024);
  });

  it('reduces the output cap for a large input and keeps estimated input + output cost <= balance', () => {
    // gemini-3.5-flash ($1.50/$9.00): 10,000 input tokens = 3 wallet tokens; 2 tokens left -> floor(2 / 0.0018) = 1111
    const walletBalance = 5;
    const estimatedInputTokens = 10_000;
    const cap = computeMaxOutputTokensWithInput({
      walletBalance,
      pricing: geminiPricing,
      estimatedInputTokens,
    });
    expect(cap).toBe(1111);
    expect(cap).toBeLessThan(PER_REQUEST_MAX_OUTPUT_TOKENS);

    const estimatedTotalCost =
      estimatedInputTokens * walletTokensPerVendorToken(geminiPricing, 'input') +
      cap * walletTokensPerVendorToken(geminiPricing, 'output');
    expect(estimatedTotalCost).toBeLessThanOrEqual(walletBalance);
  });

  it('returns 0 when estimated input cost equals or exceeds wallet balance', () => {
    // Exact boundary: 10,000 input tokens on gemini-3.5-flash costs exactly 3 wallet tokens
    expect(computeMaxOutputTokensWithInput({
      walletBalance: 3,
      pricing: geminiPricing,
      estimatedInputTokens: 10_000,
    })).toBe(0);

    // Remaining balance too small to fund even 1 output token (3333 * 0.0003 = 0.9999, 0.0001 / 0.0018 < 1)
    expect(computeMaxOutputTokensWithInput({
      walletBalance: 1,
      pricing: geminiPricing,
      estimatedInputTokens: 3_333,
    })).toBe(0);
  });

  it('returns 0 for gemini-3.5-flash ($1.50/$9.00) with 1 token balance and 1,000,000-char input', () => {
    const estimatedInputTokens = estimateInputTokens(['가'.repeat(1_000_000)], 'gemini');
    expect(estimatedInputTokens).toBe(1_200_000);
    expect(computeMaxOutputTokensWithInput({
      walletBalance: 1,
      pricing: geminiPricing,
      estimatedInputTokens,
    })).toBe(0);
  });

  it('matches computeMaxOutputTokens when estimated input is 0 and handles non-positive balances', () => {
    expect(computeMaxOutputTokensWithInput({
      walletBalance: 1,
      pricing: geminiPricing,
      estimatedInputTokens: 0,
    })).toBe(computeMaxOutputTokens({ walletBalance: 1, pricing: geminiPricing }));

    expect(computeMaxOutputTokensWithInput({
      walletBalance: 0,
      pricing: geminiPricing,
      estimatedInputTokens: 100,
    })).toBe(0);
    expect(computeMaxOutputTokensWithInput({
      walletBalance: -5,
      pricing: geminiPricing,
      estimatedInputTokens: 0,
    })).toBe(0);
  });

  it('applies vendor-specific input/output pricing across OpenAI and Anthropic models', () => {
    const openaiPricing = OPENAI_PRICING_USD_PER_MILLION['gpt-4o-mini'];
    const anthropicPricing = ANTHROPIC_PRICING_USD_PER_MILLION['claude-sonnet-5'];
    // claude-sonnet-5 ($2/$10): 5,000 input tokens = 2 wallet tokens -> 1 token balance is insufficient
    expect(computeMaxOutputTokensWithInput({
      walletBalance: 1,
      pricing: anthropicPricing,
      estimatedInputTokens: 5_000,
    })).toBe(0);
    // gpt-4o-mini ($0.15/$0.60): 5,000 input tokens = 0.15 wallet tokens -> 0.85 left -> plenty of output tokens
    const openaiCap = computeMaxOutputTokensWithInput({
      walletBalance: 1,
      pricing: openaiPricing,
      estimatedInputTokens: 5_000,
    });
    expect(openaiCap).toBeGreaterThan(0);
    expect(openaiCap).toBeLessThanOrEqual(PER_REQUEST_MAX_OUTPUT_TOKENS);
  });
});
