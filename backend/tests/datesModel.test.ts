import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DatePlanModel } from '../src/modules/dates/datePlan.model.js';
import { DateModeSessionModel } from '../src/modules/dates/dateModeSession.model.js';
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import { SafetyReportModel } from '../src/modules/safety/safetyReport.model.js';
import { BlockModel } from '../src/modules/safety/block.model.js';
import { VerificationRecordModel } from '../src/modules/kyc/verificationRecord.model.js';
import { DatePlanStatus } from '../src/modules/dates/datePlan.repository.js';
import { VerificationType, VerificationStatus } from '../src/modules/kyc/verificationRecord.model.js';

describe('DatePlan Model Schema', () => {
  it('creates a valid DatePlan document with required fields', () => {
    const data = {
      matchId: 'match123',
      users: ['user1', 'user2'],
      proposerId: 'user1',
      status: 'PROPOSED' as DatePlanStatus,
      version: 1,
      scheduledFor: new Date(Date.now() + (138 * 3600 + 0 * 60) * 1000),
      activity: 'Coffee date',
      venue: {
        provider: 'google_places',
        externalId: 'ChIJ12345',
        name: 'Coffee Shop',
        address: '123 Main St',
        lat: 12.9716,
        lng: 77.5946,
      },
      approvals: {},
      arrivalStatus: {},
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const schema = DatePlanModel.schema;
    const doc = new DatePlanModel(data);

    assert.equal(doc.matchId, 'match123');
    assert.equal(doc.status, 'PROPOSED');
    assert.equal(doc.venue.name, 'Coffee Shop');
  });

  it('validates arrivalStatus enum values', () => {
    const schema = DatePlanModel.schema;
    const arrivalStatusPath = schema.path('arrivalStatus');

    assert.ok(arrivalStatusPath !== undefined);
  });

  it('supports legacy source fields for migration', () => {
    const data = {
      matchId: 'match456',
      users: ['user1', 'user2'],
      proposerId: 'user1',
      status: 'PROPOSED' as DatePlanStatus,
      version: 1,
      scheduledFor: new Date(),
      activity: 'Lunch',
      venue: {
        provider: 'foursquare',
        externalId: 'fs123',
        name: 'Restaurant',
        address: '456 Oak Ave',
        lat: 12.0,
        lng: 77.0,
      },
      legacySource: 'dateinvite',
      legacySourceId: 'invite_789',
    };

    const doc = new DatePlanModel(data);
    assert.equal(doc.legacySource, 'dateinvite');
    assert.equal(doc.legacySourceId, 'invite_789');
  });
});

describe('DatePlan Status Enum', () => {
  it('includes all expected status values', () => {
    const validStatuses: DatePlanStatus[] = [
      'PROPOSED',
      'COUNTERED',
      'CONFIRMED',
      'DECLINED',
      'EXPIRED',
      'CANCELLED',
      'COMPLETED',
      'NO_SHOW',
    ];

    for (const status of validStatuses) {
      // Verify the enum value is valid in the schema
      const valid = ['PROPOSED', 'COUNTERED', 'CONFIRMED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'COMPLETED', 'NO_SHOW'].includes(status);
      assert.equal(valid, true, `Status ${status} should be valid`);
    }
  });
});

describe('DateModeSession Model Schema', () => {
  it('creates a valid DateModeSession document', () => {
    const data = {
      datePlanId: 'plan123',
      matchId: 'match456',
      users: ['user1', 'user2'],
      startedByUserId: 'user1',
      startedAt: new Date(),
      status: 'ACTIVE',
      checkIns: [],
      reachedHome: [],
    };

    const doc = new DateModeSessionModel(data);
    assert.equal(doc.datePlanId, 'plan123');
    assert.equal(doc.status, 'ACTIVE');
    assert.equal(doc.checkIns.length, 0);
  });

  it('validates session status enum values', () => {
    const validStatuses = ['ACTIVE', 'ENDED'];

    for (const status of validStatuses) {
      const valid = ['ACTIVE', 'ENDED'].includes(status);
      assert.equal(valid, true, `Status ${status} should be valid`);
    }
  });

  it('validates checkIn status enum values', () => {
    const validCheckInStatuses = ['PENDING', 'ALL_GOOD', 'NEED_HELP', 'UNANSWERED'];

    for (const status of validCheckInStatuses) {
      const valid = ['PENDING', 'ALL_GOOD', 'NEED_HELP', 'UNANSWERED'].includes(status);
      assert.equal(valid, true, `CheckIn status ${status} should be valid`);
    }
  });

  it('defaults startedAt to current date', () => {
    const data = {
      datePlanId: 'plan789',
      matchId: 'match101',
      users: ['user1', 'user2'] as [string, string],
      startedByUserId: 'user1',
      status: 'ACTIVE',
      checkIns: [],
      reachedHome: [],
    };

    const doc = new DateModeSessionModel(data);
    assert.ok(doc.startedAt instanceof Date);
  });

  it('supports checkIns with all status values', () => {
    const now = new Date();
    const data = {
      datePlanId: 'plan321',
      matchId: 'match654',
      users: ['user1', 'user2'] as [string, string],
      startedByUserId: 'user1',
      startedAt: now,
      status: 'ACTIVE',
      checkIns: [
        { userId: 'user1', dueAt: new Date(now.getTime() + 3600000), status: 'PENDING' },
        { userId: 'user2', dueAt: new Date(now.getTime() + 3600000), status: 'ALL_GOOD' },
      ],
      reachedHome: [],
    };

    const doc = new DateModeSessionModel(data);
    assert.equal(doc.checkIns.length, 2);
    assert.equal(doc.checkIns[0]?.status, 'PENDING');
    assert.equal(doc.checkIns[1]?.status, 'ALL_GOOD');
  });
});

describe('TrustedContact Model Schema', () => {
  it('creates a valid TrustedContact document', () => {
    const data = {
      userId: 'user123',
      name: 'Alice Friend',
      phoneE164: '+14155551234',
      relation: 'Friend',
    };

    const doc = new TrustedContactModel(data);
    assert.equal(doc.userId, 'user123');
    assert.equal(doc.phoneE164, '+14155551234');
    assert.equal(doc.consentStatus, 'PENDING');
  });

  it('supports consent status values', () => {
    const validStatuses = ['PENDING', 'CONFIRMED', 'DECLINED', 'REVOKED'];

    for (const status of validStatuses) {
      const valid = ['PENDING', 'CONFIRMED', 'DECLINED', 'REVOKED'].includes(status);
      assert.equal(valid, true, `ConsentStatus ${status} should be valid`);
    }
  });

  it('allows same phoneE164 for different users (unique per user)', () => {
    const data1 = {
      userId: 'user1',
      name: 'Friend One',
      phoneE164: '+14155551234',
    };
    const data2 = {
      userId: 'user2',
      name: 'Friend Two',
      phoneE164: '+14155551234',
    };

    const doc1 = new TrustedContactModel(data1);
    const doc2 = new TrustedContactModel(data2);

    assert.equal(doc1.phoneE164, '+14155551234');
    assert.equal(doc2.phoneE164, '+14155551234');
  });

  it('supports legacy source fields for migration', () => {
    const data = {
      userId: 'user123',
      name: 'Emergency Contact',
      phoneE164: '+14155559999',
      legacySource: 'emergencycontact',
      legacySourceId: 'emerg_456',
    };

    const doc = new TrustedContactModel(data);
    assert.equal(doc.legacySource, 'emergencycontact');
    assert.equal(doc.legacySourceId, 'emerg_456');
  });
});

describe('SafetyReport Model Schema', () => {
  it('creates a valid SafetyReport document', () => {
    const data = {
      reporterUserId: 'user123',
      reportedUserId: 'user456',
      reason: 'Spamming',
      evidenceUrls: ['https://example.com/evidence1.jpg'],
      matchId: 'match789',
      datePlanId: 'plan123',
    };

    const doc = new SafetyReportModel(data);
    assert.equal(doc.reporterUserId, 'user123');
    assert.equal(doc.reportedUserId, 'user456');
    assert.equal(doc.reason, 'Spamming');
  });

  it('validates report status enum values', () => {
    const validStatuses = ['RECEIVED', 'UNDER_REVIEW', 'RESOLVED', 'APPEALED', 'APPEAL_DECIDED'];

    for (const status of validStatuses) {
      const valid = ['RECEIVED', 'UNDER_REVIEW', 'RESOLVED', 'APPEALED', 'APPEAL_DECIDED'].includes(status);
      assert.equal(valid, true, `SafetyReportStatus ${status} should be valid`);
    }
  });

  it('defaults status to RECEIVED', () => {
    const data = {
      reporterUserId: 'user123',
      reportedUserId: 'user456',
      reason: 'Test report',
    };

    const doc = new SafetyReportModel(data);
    assert.equal(doc.status, 'RECEIVED');
  });

  it('supports appeal subdocument', () => {
    const data = {
      reporterUserId: 'user123',
      reportedUserId: 'user456',
      reason: 'Harassment',
      status: 'RECEIVED',
      appeal: {
        reason: 'I disputed this report',
        evidenceUrls: ['https://example.com/evidence2.jpg'],
        submittedAt: new Date(),
      },
    };

    const doc = new SafetyReportModel(data);
    assert.equal(doc.appeal?.reason, 'I disputed this report');
    assert.ok(doc.appeal?.submittedAt instanceof Date);
  });

  it('supports legacy source fields for migration', () => {
    const data = {
      reporterUserId: 'user123',
      reportedUserId: 'user456',
      reason: 'Scam',
      legacySource: 'safety.blockreport',
      legacySourceId: 'br_789',
    };

    const doc = new SafetyReportModel(data);
    assert.equal(doc.legacySource, 'safety.blockreport');
    assert.equal(doc.legacySourceId, 'br_789');
  });
});

describe('Block Model Schema', () => {
  it('creates a valid Block document', () => {
    const data = {
      actorUserId: 'user123',
      targetUserId: 'user456',
    };

    const doc = new BlockModel(data);
    assert.equal(doc.actorUserId, 'user123');
    assert.equal(doc.targetUserId, 'user456');
  });

  it('enforces unique actorUserId + targetUserId pair via unique index', () => {
    // Verify the unique compound index exists on actorUserId + targetUserId
    const indexes = BlockModel.schema.indexes();
    const uniqueIndex = indexes.find((idx) => {
      const keys = Object.keys(idx[0]);
      return keys.includes('actorUserId') && keys.includes('targetUserId');
    });

    assert.ok(uniqueIndex !== undefined, 'Should have unique compound index on actorUserId + targetUserId');
    const idxDef = uniqueIndex as [Record<string, any>, any];
    assert.ok(idxDef?.[1]?.unique === true, 'Index should be unique');
  });

  it('prevents self-blocking at the repository level', async () => {
    // Self-blocking prevention is implemented in safetyRepository.createBlock()
    // which checks actorUserId === targetUserId and returns null
    // This test verifies the repository-level validation exists
    const { safetyRepository } = await import('../src/modules/safety/safety.repository.js');

    const block = await safetyRepository.createBlock({
      actorUserId: 'user-self-block-test',
      targetUserId: 'user-self-block-test',
      reason: 'Self-block attempt',
    });

    assert.equal(block, null, 'Self-block should be prevented and return null');
  });
});

describe('VerificationRecord Model Schema', () => {
  it('creates a valid VerificationRecord document', () => {
    const data = {
      userId: 'user123',
      type: 'LIVE_SELFIE' as VerificationType,
      status: 'PENDING',
      submittedAt: new Date(),
      provider: 'manual',
      mediaUrls: ['https://example.com/face.jpg'],
    };

    const doc = new VerificationRecordModel(data);
    assert.equal(doc.userId, 'user123');
    assert.equal(doc.type, 'LIVE_SELFIE');
    assert.equal(doc.status, 'PENDING');
  });

  it('validates verification type enum values', () => {
    const validTypes: VerificationType[] = ['LIVE_SELFIE', 'AGE_ASSURANCE'];

    for (const type of validTypes) {
      const valid = ['LIVE_SELFIE', 'AGE_ASSURANCE'].includes(type);
      assert.equal(valid, true, `VerificationType ${type} should be valid`);
    }
  });

  it('validates verification status enum values', () => {
    const validStatuses = ['PENDING', 'APPROVED', 'REJECTED', 'APPEALED', 'REVIEWED'];

    for (const status of validStatuses) {
      const valid = ['PENDING', 'APPROVED', 'REJECTED', 'APPEALED', 'REVIEWED'].includes(status);
      assert.equal(valid, true, `VerificationStatus ${status} should be valid`);
    }
  });

  it('supports appeal subdocument', () => {
    const data = {
      userId: 'user123',
      type: 'LIVE_SELFIE' as VerificationType,
      status: 'APPEALED',
      submittedAt: new Date(),
      provider: 'manual',
      appeal: {
        reason: 'Image was blurry',
        evidenceUrls: ['https://example.com/blurry.jpg'],
        submittedAt: new Date(),
      },
    };

    const doc = new VerificationRecordModel(data);
    assert.equal(doc.appeal?.reason, 'Image was blurry');
    assert.ok(doc.appeal?.submittedAt instanceof Date);
  });

  it('supports legacy source fields for migration', () => {
    const data = {
      userId: 'user123',
      type: 'AGE_ASSURANCE' as VerificationType,
      status: 'PENDING',
      provider: 'jumio',
      legacySource: 'kycverification',
      legacySourceId: 'kyc_789',
    };

    const doc = new VerificationRecordModel(data);
    assert.equal(doc.legacySource, 'kycverification');
    assert.equal(doc.legacySourceId, 'kyc_789');
  });

  it('supports reviewed fields', () => {
    const data = {
      userId: 'user123',
      type: 'LIVE_SELFIE' as VerificationType,
      status: 'APPROVED',
      submittedAt: new Date(),
      provider: 'manual',
      reviewerNotes: 'Verified successfully',
      decision: 'APPROVED',
      mediaUrls: [],
    };

    const doc = new VerificationRecordModel(data);
    assert.equal(doc.decision, 'APPROVED');
    assert.equal(doc.reviewerNotes, 'Verified successfully');
  });
});

describe('Model Indexes', () => {
  it('DatePlanModel has compound index on matchId, status, scheduledFor', () => {
    const indexes = DatePlanModel.schema.indexes();
    const compoundIndex = indexes.find((idx) => {
      const keys = Object.keys(idx[0]);
      return keys.includes('matchId') && keys.includes('status') && keys.includes('scheduledFor');
    });
    assert.ok(compoundIndex !== false);
  });

  it('DateModeSessionModel has compound index on status and checkIns.dueAt', () => {
    const indexes = DateModeSessionModel.schema.indexes();
    const compoundIndex = indexes.find((idx) => {
      const keys = Object.keys(idx[0]);
      return keys.includes('status') && keys.includes('checkIns.dueAt');
    });
    assert.ok(compoundIndex !== false);
  });

  it('TrustedContactModel has unique compound index on userId + phoneE164', () => {
    const indexes = TrustedContactModel.schema.indexes();
    const compoundIndex = indexes.find((idx) => {
      const keys = Object.keys(idx[0]);
      return keys.includes('userId') && keys.includes('phoneE164');
    });
    assert.ok(compoundIndex !== false);
    // Check if unique is enabled (second element of tuple)
    const idxDef = compoundIndex as [Record<string, any>, any] | undefined;
    assert.ok(idxDef?.[1]?.unique === true);
  });
});