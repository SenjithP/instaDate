import { questsRepository } from './quests.repository.js';

export const questsService = {
  async createQuest(input: {
    title: string;
    description: string;
    category: string;
    rewardType: string;
    rewardAmount: number;
    rewardItemId?: string;
    expiresAt?: Date;
    isRepeatable?: boolean;
    checkpoints?: any[];
    isActive?: boolean;
  }): Promise<any> {
    return await questsRepository.createQuest(input);
  },

  async getQuest(id: string): Promise<any | null> {
    return await questsRepository.getQuest(id);
  },

  async getActiveQuestByCategory(category: string): Promise<any | null> {
    return await questsRepository.getActiveQuestByCategory(category);
  },

  async completeCheckpoint(questId: string, checkpointIndex: number): Promise<any | null> {
    const quest = await questsRepository.getQuest(questId);
    if (!quest) {
      throw new Error('Quest not found');
    }
    if (!quest.checkpoints || checkpointIndex >= quest.checkpoints.length) {
      throw new Error('Checkpoint not found');
    }
    return await questsRepository.completeCheckpoint(questId, checkpointIndex);
  },
};