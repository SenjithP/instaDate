import { emitToUser } from '../../realtime/socket.js';
import { aiRepository } from './ai.repository.js';
import { aiProviderFactory } from './ai.provider.js';
import { isDatabaseEnabled } from '../../config/database.js';

export class AiService {
  async generateResponse(userId: string, featureType: string, prompt: string, providerName: string): Promise<any> {
    const provider = aiProviderFactory.getProvider(providerName as any);

    const response = await provider.getResponse(prompt);

    const interaction = await aiRepository.createInteraction({
      userId,
      featureType,
      prompt,
      response,
      provider: providerName,
      tokensUsed: 0,
      costUsd: 0,
      status: 'SUCCESS',
    });

    emitToUser(userId, 'ai_response_generated', {
      featureType,
      response,
      provider: providerName,
    });

    return interaction;
  }

  async getUserInteractions(userId: string): Promise<any[]> {
    return await aiRepository.getInteractions(userId);
  }

  async getInteraction(userId: string, interactionId: string): Promise<any | null> {
    const interactions = await aiRepository.getInteractions(userId);
    return interactions.find((i) => i.id === interactionId) || null;
  }
}