import { fetchWithDeadline } from '../../utils/providerRequest.js';

interface AiProvider {
  name: string;
  getResponse(prompt: string): Promise<string>;
}

interface ProviderOptions {
  timeoutMs?: number;
}

export class BaseAiProvider implements AiProvider {
  name: string;

  constructor(name: string) {
    this.name = name;
  }

  async getResponse(prompt: string, options: ProviderOptions = {}): Promise<string> {
    const { timeoutMs = 10000 } = options;
    const { body } = await fetchWithDeadline(
      this.name,
      this.getEndpoint(),
      { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ prompt }) },
      timeoutMs,
      async (res: Response) => {
        const data = await res.json() as any;
        return JSON.stringify(data);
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

export type AiProviderName = 'openai' | 'anthropic';

export interface AiProviderFactory {
  getProvider(providerName: AiProviderName): AiProvider;
}

export const aiProviderFactory: AiProviderFactory = {
  getProvider(providerName: AiProviderName): AiProvider {
    switch (providerName) {
      case 'openai':
        return new OpenAiProvider();
      case 'anthropic':
        return new AnthropicProvider();
      default:
        throw new Error(`Unsupported provider: ${providerName}`);
    }
  }
};
