import 'server-only';
import Anthropic from '@anthropic-ai/sdk';
import { PROVIDER_CALL_TIMEOUT_MS, type GenerateResult, type ProviderClient, type ProviderErrorContext, type UsageReport } from './types';
import { ProviderCallError, toSanitizedProviderError } from './errors';
import { ANTHROPIC_BASE_URL } from './endpoints';

/** Convert a Messages response to the shared provider result. */
export function mapAnthropicResponse(response: Anthropic.Messages.Message): GenerateResult {
  const usage: UsageReport = {
    inputTokens: response.usage?.input_tokens ?? 0,
    outputTokens: response.usage?.output_tokens ?? 0,
    thoughtsTokens: null,
    reported: {
      input: response.usage?.input_tokens != null,
      output: response.usage?.output_tokens != null,
    },
  };

  if (response.stop_reason === 'refusal') {
    return { text: '', finishReason: 'refusal', usage, refusal: { stage: 'output', reasonCode: 'OTHER' } };
  }

  const text = response.content.filter((block) => block.type === 'text').map((block) => block.text).join('');
  const finishReason = response.stop_reason === 'max_tokens' ? 'max_tokens' : 'stop';
  return { text, finishReason, usage, refusal: null };
}

/** Construct the SDK once; only sanitized errors leave the adapter boundary. */
export function createAnthropicProvider({ apiKey, errorContext = { keySource: 'service' } }: { apiKey: string; errorContext?: ProviderErrorContext }): ProviderClient {
  const client = new Anthropic({ apiKey, maxRetries: 0, baseURL: ANTHROPIC_BASE_URL });
  return {
    provider: 'anthropic',
    async generateContent({ model, systemInstruction, contents, maxOutputTokens, timeoutMs }) {
      // Current catalog models reject temperature; build the SDK arguments explicitly.
      let response: Anthropic.Messages.Message;
      const limit = timeoutMs ?? PROVIDER_CALL_TIMEOUT_MS;
      const signal = AbortSignal.timeout(limit);
      try {
        response = await client.messages.create({
          model,
          system: systemInstruction,
          messages: [{ role: 'user', content: contents }],
          max_tokens: maxOutputTokens,
        }, { signal, timeout: limit, maxRetries: 0 });
      } catch (err) {
        throw new ProviderCallError(toSanitizedProviderError('anthropic', err, { ...errorContext, timedOut: signal.aborted }));
      }
      return mapAnthropicResponse(response);
    },
  };
}
