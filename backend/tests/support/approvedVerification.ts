import { userRepository } from '../../src/modules/users/user.repository.js';
import { verificationRecordRepository } from '../../src/modules/kyc/verificationRecord.repository.js';

export async function approveTestAccount(userId: string) {
  for (const type of ['LIVE_SELFIE', 'AGE_ASSURANCE'] as const) {
    const record = await verificationRecordRepository.create({ userId, type, mediaUrls: [] });
    await verificationRecordRepository.updateStatus(record.id, 'APPROVED', 'APPROVED');
  }
  await userRepository.updateById(userId, {
    communityRulesAcceptedAt: new Date(), isAgeVerified: true, isPhotoVerified: true,
    photoVerifiedAt: new Date(), ageVerifiedAt: new Date(),
  });
}
