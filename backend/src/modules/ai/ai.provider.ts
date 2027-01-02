import { env } from '../../config/env.js';
import { ServiceUnavailableError } from '../../utils/errors.js';
import { fetchWithDeadline } from '../../utils/providerRequest.js';

export interface AiProviderResult {
  text: string;
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  costUsd: number;
}

export interface ProviderOptions {
  timeoutMs?: number;
  maxOutputTokens?: number;
}

export interface AiProvider {
  name: string;
  getResponse(
    prompt: string,
    options?: ProviderOptions
  ): Promise<AiProviderResult>;
}

export interface GeminiModelPricing {
  inputPer1M: number;
  outputPer1M: number;
}

export const GEMINI_INPUT_RATE_PER_1M = 0.3;
export const GEMINI_OUTPUT_RATE_PER_1M = 2.5;

export const GEMINI_MODEL_PRICING: Record<string, GeminiModelPricing> = {
  'gemini-3.5-flash-lite': { inputPer1M: 0.3, outputPer1M: 2.5 },
  'gemini-2.5-flash': { inputPer1M: 0.3, outputPer1M: 2.5 },
  'gemini-2.5-flash-lite': { inputPer1M: 0.1, outputPer1M: 0.4 },
  'gemini-2.5-pro': { inputPer1M: 1.25, outputPer1M: 10.0 },
};

export function getGeminiModelPricing(
  model: string = env.GEMINI_MODEL
): GeminiModelPricing {
  if (!Object.prototype.hasOwnProperty.call(GEMINI_MODEL_PRICING, model)) {
    throw new ServiceUnavailableError(
      `Unsupported Gemini model pricing configuration: ${model}`,
      'AI_UNAVAILABLE'
    );
  }
  return GEMINI_MODEL_PRICING[model]!;
}

export function estimateTokens(text: string): number {
  return Math.max(1, Math.ceil(text.length / 4));
}

function computeCostUsd(
  promptTokens: number,
  completionTokens: number,
  inputRatePer1M: number,
  outputRatePer1M: number
): number {
  return Number(
    (
      (promptTokens * inputRatePer1M + completionTokens * outputRatePer1M) /
      1_000_000
    ).toFixed(6)
  );
}

export class BaseAiProvider implements AiProvider {
  name: string;

  constructor(name: string) {
    this.name = name;
  }

  async getResponse(
    prompt: string,
    options: ProviderOptions = {}
  ): Promise<AiProviderResult> {
    const { timeoutMs = 10000 } = options;
    const { body } = await fetchWithDeadline(
      this.name,
      this.getEndpoint(),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt }),
      },
      timeoutMs,
      async (res: Response) => {
        const data = (await res.json()) as Record<string, unknown>;
        const text = JSON.stringify(data);
        const usage = data.usage as
          | {
              prompt_tokens?: number;
              completion_tokens?: number;
              input_tokens?: number;
              output_tokens?: number;
              total_tokens?: number;
            }
          | undefined;
        const promptTokens =
          usage?.prompt_tokens ??
          usage?.input_tokens ??
          estimateTokens(prompt);
        const completionTokens =
          usage?.completion_tokens ??
          usage?.output_tokens ??
          estimateTokens(text);
        const totalTokens =
          usage?.total_tokens ?? promptTokens + completionTokens;
        return {
          text,
          promptTokens,
          completionTokens,
          totalTokens,
          costUsd: computeCostUsd(promptTokens, completionTokens, 0.5, 1.5),
        };
      }
    );
    return body;
  }

  protected getEndpoint(): string {
    throw new Error('getEndpoint must be implemented');
  }
}

export class OpenAiProvider extends BaseAiProvider {
  constructor() {
    super('openai');
  }

  override getEndpoint(): string {
    return 'https://api.openai.com/v1/chat/completions';
  }
}

export class AnthropicProvider extends BaseAiProvider {
  constructor() {
    super('anthropic');
  }

  override getEndpoint(): string {
    return 'https://api.anthropic.com/v1/messages';
  }
}

export class GeminiProvider implements AiProvider {
  name = 'gemini';

  async getResponse(
    prompt: string,
    options: ProviderOptions = {}
  ): Promise<AiProviderResult> {
    if (!env.GEMINI_API_KEY) {
      throw new ServiceUnavailableError(
        'Gemini AI provider is not configured',
        'AI_UNAVAILABLE'
      );
    }

    const pricing = getGeminiModelPricing(env.GEMINI_MODEL);
    const { timeoutMs = 5000 } = options;
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(env.GEMINI_MODEL)}:generateContent`;
    try {
      const { body } = await fetchWithDeadline(
        this.name,
        endpoint,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': env.GEMINI_API_KEY,
          },
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            ...(typeof options.maxOutputTokens === 'number'
              ? {
                  generationConfig: {
                    maxOutputTokens: Math.max(
                      1,
                      Math.floor(options.maxOutputTokens)
                    ),
                  },
                }
              : {}),
          }),
        },
        timeoutMs,
        async (res: Response) => {
          if (!res.ok) {
            throw new ServiceUnavailableError(
              `Gemini AI returned HTTP ${res.status}`,
              'AI_UNAVAILABLE'
            );
          }
          const data = (await res.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
            usageMetadata?: {
              promptTokenCount?: number;
              candidatesTokenCount?: number;
              thoughtsTokenCount?: number;
              totalTokenCount?: number;
            };
          };
          const candidateText = data.candidates?.[0]?.content?.parts?.[0]?.text;
          if (typeof candidateText !== 'string' || candidateText.trim().length === 0) {
            throw new ServiceUnavailableError(
              'Gemini AI returned empty output',
              'AI_UNAVAILABLE'
            );
          }
          const text = candidateText.trim();
          const promptTokens =
            data.usageMetadata?.promptTokenCount ?? estimateTokens(prompt);
          const candidateTokens =
            data.usageMetadata?.candidatesTokenCount ?? estimateTokens(text);
          const thinkingTokens = data.usageMetadata?.thoughtsTokenCount ?? 0;
          const completionTokens = candidateTokens + thinkingTokens;
          const totalTokens =
            data.usageMetadata?.totalTokenCount ??
            promptTokens + completionTokens;
          return {
            text,
            promptTokens,
            completionTokens,
            totalTokens,
            costUsd: computeCostUsd(
              promptTokens,
              completionTokens,
              pricing.inputPer1M,
              pricing.outputPer1M
            ),
          };
        }
      );
      return body;
    } catch (err) {
      if (err instanceof ServiceUnavailableError) {
        throw err;
      }
      throw new ServiceUnavailableError(
        'Gemini AI provider request failed',
        'AI_UNAVAILABLE'
      );
    }
  }
}

export type AiProviderName = 'gemini' | 'openai' | 'anthropic';

export interface AiProviderFactory {
  getProvider(providerName: AiProviderName): AiProvider;
}

export const aiProviderFactory: AiProviderFactory = {
  getProvider(providerName: AiProviderName): AiProvider {
    switch (providerName) {
      case 'gemini':
        return new GeminiProvider();
      case 'openai':
        return new OpenAiProvider();
      case 'anthropic':
        return new AnthropicProvider();
      default:
        throw new Error(`Unsupported provider: ${providerName}`);
    }
  },
};
