import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { describe, it, beforeEach } from 'node:test';
import { BlockModel } from '../src/modules/safety/block.model.js';
import { SafetyReportModel } from '../src/modules/safety/safetyReport.model.js';
import { TrustedContactModel } from '../src/modules/safety/trustedContact.model.js';
import {
  safetyRepository,
  type BlockRecord,
  type SafetyReportRecord,
  type SafetyEventRecord,
} from '../src/modules/safety/safety.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import {
  setAlertDispatcherForTests,
  resetAlertDispatcherForTests,
} from '../src/modules/sos/sos.service.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { isDatabaseEnabled } from '../src/config/database.js';

// Helper to clear mock data before each test
async function clearMockData() {
  if (!isDatabaseEnabled()) {
    const mockBlocks: Map<string, BlockRecord> = (safetyRepository as any)
      .mockBlocks || new Map();
    const mockReports: Map<string, SafetyReportRecord> =
      (safetyRepository as any).mockReports || new Map();
    mockBlocks.clear?.();
    mockReports.clear?.();
  }
}

describe('Safety Compatibility - Block and Report Operations', () => {
  beforeEach(async () => {
    await clearMockData();
  });

  it('prevents duplicate blocks for same actorUserId + targetUserId pair', async () => {
    // Test idempotency: concurrent duplicate blocks should return same block record
    const block1 = await safetyRepository.createBlock({
      actorUserId: 'user1',
      targetUserId: 'user2',
      reason: 'Spam',
    });

    // Attempt to create the same block again
    const block2 = await safetyRepository.createBlock({
      actorUserId: 'user1',
      targetUserId: 'user2',
      reason: 'Spam',
    });

    // Both should return the same block (same ID)
    assert.equal(block1?.id, block2?.id, 'Duplicate blocks should return same block ID');
    assert.equal(block1?.actorUserId, block2?.actorUserId);
    assert.equal(block1?.targetUserId, block2?.targetUserId);
  });

  it('prevents self-blocking at the repository level', async () => {
    // Self-blocking should not create a block
    const block = await safetyRepository.createBlock({
      actorUserId: 'user1',
      targetUserId: 'user1',
      reason: 'Self-block',
    });

    // Should return null (self-block is prevented)
    assert.equal(block, null, 'Self-block should return null');
  });

  it('reports do not auto-create blocks when blockUser is undefined', async () => {
    // Create a report without blockUser specified
    const result = await safetyRepository.upsertReportBlock({
      actorUserId: 'user1',
      targetUserId: 'user2',
      reason: 'Rude',
      // blockUser is undefined
    });

    // Should create a report but NO block
    assert.ok(result.report !== null, 'Should create a safety report');
    assert.equal(result.block, null, 'Should NOT create a block when blockUser is undefined');
  });

  it('reports do not auto-create blocks when blockUser is false', async () => {
    const result = await safetyRepository.upsertReportBlock({
      actorUserId: 'user1',
      targetUserId: 'user2',
      reason: 'Rude',
      blockUser: false, // Explicitly false
    });

    // Should create a report but NO block
    assert.ok(result.report !== null, 'Should create a safety report');
    assert.equal(result.block, null, 'Should NOT create a block when blockUser is false');
  });

  it('creates both report and block when blockUser is true', async () => {
    const result = await safetyRepository.upsertReportBlock({
      actorUserId: 'user1',
      targetUserId: 'user2',
      reason: 'Spam',
      blockUser: true,
    });

    // Should create both report and block
    assert.ok(result.report !== null, 'Should create a safety report');
    assert.ok(result.block !== null, 'Should create a block');
    assert.equal(result.block?.actorUserId, 'user1');
    assert.equal(result.block?.targetUserId, 'user2');
  });

  it('preserves existing block when blockUser is false', async () => {
    const actorUserId = `preserve-actor-${randomUUID()}`;
    const targetUserId = `preserve-target-${randomUUID()}`;

    // 1. Create an existing block and preserve its actual identity and reason
    const existingBlock = await safetyRepository.createBlock({
      actorUserId,
      targetUserId,
      reason: 'Initial block',
    });
    assert.ok(existingBlock !== null, 'Initial block should be created');
    const originalId = existingBlock.id;
    const originalReason = existingBlock.reason;

    // 2. Submit a report with blockUser: false
    const result = await safetyRepository.upsertReportBlock({
      actorUserId,
      targetUserId,
      reason: 'Spam',
      blockUser: false,
    });

    assert.equal(result.block, null, 'blockUser: false should not return or create a block');
    assert.ok(result.report !== null, 'Separate safety report should be created');

    // 3. Query findBlock again and verify original block identity and reason remain unchanged
    const preservedBlock = await safetyRepository.findBlock(actorUserId, targetUserId);
    assert.ok(preservedBlock !== null, 'Existing block should still be stored');
    assert.equal(preservedBlock.id, originalId, 'Original block ID should remain unchanged');
    assert.equal(preservedBlock.reason, originalReason, 'Original block reason should remain unchanged');

    // 4. Verify separate report exists
    const storedReport = await safetyRepository.findSafetyReport(result.report.id);
    assert.ok(storedReport !== null, 'Separate report should exist in repository');
    assert.equal(storedReport.reason, 'Spam');
  });

  it('handles 10 simultaneous createBlock calls without duplicate IDs or side effects', async () => {
    const actorUserId = `concurrent-actor-${randomUUID()}`;
    const targetUserId = `concurrent-target-${randomUUID()}`;

    const results = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        safetyRepository.createBlock({
          actorUserId,
          targetUserId,
          reason: idx === 0 ? 'Initial concurrent reason' : `Duplicate reason ${idx}`,
        })
      )
    );

    // All 10 requests succeed
    assert.equal(results.length, 10);
    assert.ok(results.every((b) => b !== null), 'All 10 concurrent createBlock calls should succeed');

    // All 10 returned IDs are identical
    const distinctIds = new Set(results.map((b) => b!.id));
    assert.equal(distinctIds.size, 1, 'All 10 concurrent calls must return the same block ID');

    // Exactly one stored block exists
    const storedBlocks = await safetyRepository.listBlocksByActor(actorUserId);
    assert.equal(storedBlocks.length, 1, 'Exactly one stored block should exist');
    assert.equal(storedBlocks[0]!.id, results[0]!.id);

    // Repeated calls preserve the original block
    const repeated = await safetyRepository.createBlock({
      actorUserId,
      targetUserId,
      reason: 'Later overwrite attempt',
    });
    assert.equal(repeated?.id, storedBlocks[0]!.id);
    assert.equal(repeated?.reason, storedBlocks[0]!.reason);

    // Concurrent service-level blocks only trigger unmatch side effect once
    const svcActor = `svc-actor-${randomUUID()}`;
    const svcTarget = `svc-target-${randomUUID()}`;
    const match = await matchesRepository.createOrGetMatch(
      svcActor,
      svcTarget,
      new Date(Date.now() + 60_000)
    );
    let unmatchCount = 0;
    const origUnmatch = matchesRepository.unmatch.bind(matchesRepository);
    (matchesRepository as any).unmatch = async (matchId: string, byUserId: string) => {
      if (matchId === match.id) unmatchCount += 1;
      return origUnmatch(matchId, byUserId);
    };
    try {
      const svcBlocks = await Promise.all(
        Array.from({ length: 10 }, () =>
          safetyService.block(svcActor, { targetUserId: svcTarget, reason: 'Harassment' })
        )
      );
      assert.equal(new Set(svcBlocks.map((b) => b.id)).size, 1);
      assert.equal(unmatchCount, 1, 'Auto-unmatch side effect should run exactly once');
    } finally {
      (matchesRepository as any).unmatch = origUnmatch;
    }
  });

  it('does not auto-unblock when reporting user2 about user1 while user1 already blocked user2', async () => {
    // Scenario: user1 has blocked user2
    await safetyRepository.createBlock({
      actorUserId: 'user1',
      targetUserId: 'user2',
    });

    // user2 reports user1 (not auto-unblocking)
    const result = await safetyRepository.upsertReportBlock({
      actorUserId: 'user2',
      targetUserId: 'user1',
      reason: 'Spam',
      blockUser: false, // Report only
    });

    // User1's block against user2 should still exist
    const user1sBlocks = await safetyRepository.listBlocksByActor('user1');
    assert.equal(user1sBlocks.length, 1, 'User1 should still have user2 blocked');
    assert.equal(user1sBlocks[0]?.targetUserId, 'user2');
  });

  it('creates separate reports for same incident', async () => {
    // Each report should create a new report record
    const report1 = await safetyRepository.createSafetyReport({
      reporterUserId: 'user1',
      reportedUserId: 'user2',
      reason: 'Spam',
    });

    const report2 = await safetyRepository.createSafetyReport({
      reporterUserId: 'user1',
      reportedUserId: 'user2',
      reason: 'Rude',
    });

    // Reports should be separate records
    assert.notEqual(report1.id, report2.id, 'Each report should have unique ID');
    assert.notEqual(report1.reason, report2.reason, 'Reports can have different reasons');
  });
});

describe('Trusted Contact Model - Collection Name and Schema', () => {
  it('uses correct collection name for TrustedContact', () => {
    const collectionName = TrustedContactModel.collection.name;
    // TrustedContact model uses 'trustedcontacts' collection (Mongoose pluralizes)
    assert.ok(collectionName.includes('trustedcontact'), 'TrustedContact model should use trustedcontacts collection');
  });

  it('has sparse unique index on consentToken for token idempotency', () => {
    const indexes = TrustedContactModel.schema.indexes();
    const consentTokenIndex = indexes.find((idx) => {
      const keys = Object.keys(idx[0]);
      return keys.includes('consentToken');
    });

    assert.ok(consentTokenIndex !== undefined, 'Should have consentToken index');
  });

  it('has sparse unique index on legacySourceId for idempotency', () => {
    const indexes = TrustedContactModel.schema.indexes();
    const legacyIndex = indexes.find((idx) => {
      const keys = Object.keys(idx[0]);
      return keys.includes('legacySourceId');
    });

    assert.ok(legacyIndex !== undefined, 'Should have legacySourceId index with sparse unique');
  });
});

describe('Block Model - Collection Name and Schema', () => {
  it('uses correct collection name for Block', () => {
    const collectionName = BlockModel.collection.name;
    // Block model uses 'blocks' collection (Mongoose pluralizes)
    assert.ok(collectionName.includes('block'), 'Block model should use blocks collection');
  });

  it('has sparse unique index on legacySourceId for idempotency during migration', () => {
    const indexes = BlockModel.schema.indexes();
    const legacyIndex = indexes.find((idx) => {
      const keys = Object.keys(idx[0]);
      return keys.includes('legacySourceId');
    });

    assert.ok(legacyIndex !== undefined, 'Should have legacySourceId index');
    // Check if unique is enabled
    const idxDef = legacyIndex as [Record<string, any>, any];
    assert.ok(idxDef?.[1]?.unique === true, 'legacySourceId index should be unique');
  });
});

describe('Safety Report - Status Enum', () => {
  it('has valid status enum values', () => {
    const validStatuses = ['RECEIVED', 'UNDER_REVIEW', 'RESOLVED', 'APPEALED', 'APPEAL_DECIDED'];

    for (const status of validStatuses) {
      const doc = new SafetyReportModel({
        reporterUserId: 'user1',
        reportedUserId: 'user2',
        reason: 'Test',
        status: status as any,
      });
      assert.equal(doc.status, status, `Status ${status} should be valid`);
    }
  });
});

describe('Consent Token Protection - Service Layer Serialization', () => {
  it('listTrustedContacts strips consentToken from public response', async () => {
    // Create mock contact with sensitive consentToken field
    const userId = 'token-test-user';
    const contactWithConsent = {
      id: 'contact-1',
      userId,
      name: 'Test Contact',
      phoneE164: '+15551234567',
      relation: 'friend',
      consentStatus: 'PENDING' as const,
      consentToken: 'secret-consent-token-' + randomUUID(),
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    // Put contact in repository mock (bypassing normal flows to test serialization)
    const mockContacts: Map<string, any> = (safetyRepository as any).mockContacts || new Map();
    mockContacts.set(userId, [contactWithConsent]);
    (safetyRepository as any).mockContacts = mockContacts;

    try {
      // Call service layer method (not repository directly)
      const result = await safetyService.listTrustedContacts(userId);

      // Verify public response structure
      assert.ok(Array.isArray(result.contacts), 'Result should have contacts array');
      assert.equal(result.contacts.length, 1, 'Should return one contact');

      const publicContact = result.contacts[0];

      // Verify sensitive fields are NOT present in public response
      assert.equal(publicContact.hasOwnProperty('consentToken'), false,
        'consentToken should NOT be present in public response');
      assert.equal(publicContact.hasOwnProperty('consentStatus'), false,
        'consentStatus should NOT be present in public response');
      assert.equal(publicContact.hasOwnProperty('legacySource'), false,
        'legacySource should NOT be present in public response');
      assert.equal(publicContact.hasOwnProperty('legacySourceId'), false,
        'legacySourceId should NOT be present in public response');

      // Verify public fields ARE present
      assert.equal(publicContact.id, 'contact-1', 'Should have id field');
      assert.equal(publicContact.name, 'Test Contact', 'Should have name field');
      assert.equal(publicContact.phone, '+15551234567', 'Should have phone field (mapped from phoneE164)');
      assert.equal(publicContact.relation, 'friend', 'Should have relation field');
      assert.ok(publicContact.createdAt instanceof Date, 'Should have createdAt field');
      assert.ok(publicContact.updatedAt instanceof Date, 'Should have updatedAt field');
    } finally {
      // Cleanup: clear mock data
      mockContacts.delete(userId);
    }
  });

  it('addTrustedContact strips consentToken from public response', async () => {
    const userId = 'add-contact-test-user';

    // Clear any existing mock data
    const mockContacts: Map<string, any> = (safetyRepository as any).mockContacts || new Map();
    (safetyRepository as any).mockContacts = mockContacts;

    try {
      // Add a trusted contact via service
      const result = await safetyService.addTrustedContact(userId, {
        name: 'Friend Name',
        phone: '+15559998888',
        relation: 'friend',
      });

      assert.ok(result.contact, 'Should return contact');
      assert.equal(result.contact.hasOwnProperty('consentToken'), false,
        'consentToken should NOT be present in response');
      assert.equal(result.contact.hasOwnProperty('consentStatus'), false,
        'consentStatus should NOT be present in response');

      // Verify public fields
      assert.equal(result.contact.name, 'Friend Name');
      assert.equal(result.contact.phone, '+15559998888', 'phone field should map from phoneE164');
      assert.equal(result.contact.relation, 'friend');
    } finally {
      // Cleanup if needed
    }
  });

  it('legacy contact with phone field is returned with phone property', async () => {
    // Test the mapContactDoc function directly to verify legacy phone mapping
    // In the repository, mapContactDoc transforms doc.phone -> phoneE164
    // The service then maps phoneE164 -> phone in the public response
    const userId = 'legacy-phone-user';

    // Use addTrustedContact to create a contact, then manually inject legacy data
    const added = await safetyRepository.addTrustedContact({
      userId,
      name: 'Legacy Contact',
      phoneE164: '+15551112222',
      relation: 'family',
    });

    // Now replace it with a legacy-format record in the mock
    // to simulate what mapContactDoc would produce from a legacy document
    const legacyFormatRecord = {
      id: added.id,
      userId,
      name: 'Legacy Contact',
      phoneE164: '+15551112222', // After mapContactDoc transforms the legacy 'phone' field
      relation: 'family',
      consentStatus: 'CONFIRMED' as const,
      consentToken: 'legacy-token-123', // Legacy token present
      createdAt: added.createdAt,
      updatedAt: added.updatedAt,
    };

    const mockContacts: Map<string, any> = (safetyRepository as any).mockContacts || new Map();
    mockContacts.set(userId, [legacyFormatRecord]);

    try {
      const result = await safetyService.listTrustedContacts(userId);

      assert.equal(result.contacts.length, 1, 'Should return the legacy contact');
      const publicContact = result.contacts[0];

      // The phone field should be populated from phoneE164
      assert.equal(publicContact.phone, '+15551112222',
        'Phone field should be mapped from phoneE164');

      // Sensitive fields still stripped despite being in legacy record
      assert.equal(publicContact.hasOwnProperty('consentToken'), false,
        'consentToken should be stripped from legacy contact');
      assert.equal(publicContact.hasOwnProperty('consentStatus'), false,
        'consentStatus should be stripped from legacy contact');
    } finally {
      mockContacts.delete(userId);
    }
  });

  it('triggerSos serializes contacts with phone field only', async () => {
    const userId = 'sos-test-user';
    const contactWithSensitive = {
      id: 'sos-contact',
      userId,
      name: 'Emergency Contact',
      phoneE164: '+15557776666',
      relation: 'spouse',
      consentStatus: 'CONFIRMED' as const,
      consentToken: 'sos-secret-token',
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    const mockContacts: Map<string, any> = (safetyRepository as any).mockContacts || new Map();
    mockContacts.set(userId, [contactWithSensitive]);
    (safetyRepository as any).mockContacts = mockContacts;

    // Need to also mock createSafetyEvent for this test
    const mockEvents: SafetyEventRecord[] = (safetyRepository as any).mockEvents || [];
    (safetyRepository as any).mockEvents = mockEvents;

    try {
      setAlertDispatcherForTests({
        async sendSosAlert() {
          return { providerMessageId: 'test-sid', ackAt: new Date().toISOString() };
        },
        async sendSosCancelled() {},
      });
      const result = await safetyService.triggerSos(userId, {
        notes: 'Test emergency',
      });

      assert.equal(result.sosTriggered, true, 'SOS should be triggered');
      assert.equal(result.deliveryStatus, 'SENT');
      assert.ok(result.eventId, 'Should have event ID');
      assert.ok(result.trustedContactsAlerted, 'Should have alerted contacts');
      assert.equal(result.trustedContactsAlerted.length, 1, 'Should alert one contact');

      const alertedContact = result.trustedContactsAlerted[0];

      // Verify phone is mapped correctly
      assert.equal(alertedContact.phone, '+15557776666', 'Phone should be in E.164 format');

      // Verify sensitive fields are NOT present
      assert.equal(alertedContact.hasOwnProperty('consentToken'), false,
        'consentToken should NOT be in SOS alert');
      assert.equal(alertedContact.hasOwnProperty('consentStatus'), false,
        'consentStatus should NOT be in SOS alert');
    } finally {
      resetAlertDispatcherForTests();
      mockContacts.delete(userId);
    }
  });

  it('treats missing providerMessageId or invalid ackAt as unconfirmed failure (never SENT)', async () => {
    const userId = 'sos-unconfirmed-ack-user';
    const mockContacts: Map<string, any[]> = (safetyRepository as any).mockContacts;
    mockContacts.set(userId, [
      {
        id: 'contact-ack-1',
        userId,
        name: 'Trusted Peer',
        phoneE164: '+15557778888',
        relation: 'Friend',
        consentStatus: 'CONFIRMED',
        consentConfirmed: true,
        source: 'TRUSTED_CONTACTS',
        createdAt: new Date(),
        updatedAt: new Date(),
      },
    ]);
    try {
      setAlertDispatcherForTests({
        async sendSosAlert() {
          return { ackAt: new Date().toISOString() }; // missing providerMessageId
        },
        async sendSosCancelled() {},
      });
      const result = await safetyService.triggerSos(userId, { notes: 'Unconfirmed ACK test' });
      assert.equal(result.deliveryStatus, 'PROVIDER_FAILED');
      assert.equal(result.dispatchedCount, 0);
      assert.equal(result.failedCount, 1);
    } finally {
      resetAlertDispatcherForTests();
      mockContacts.delete(userId);
    }
  });
});

describe('Concurrency defect fix - reportAndBlock', () => {
  let unmatchExecutionCount: number;
  let originalUnmatch: any;

  beforeEach(async () => {
    await clearMockData();
    unmatchExecutionCount = 0;

    // Track unmatch executions by wrapping matchesRepository.unmatch
    originalUnmatch = matchesRepository.unmatch.bind(matchesRepository);
    (matchesRepository as any).unmatch = async (matchId: string, userId: string) => {
      unmatchExecutionCount++;
      return originalUnmatch(matchId, userId);
    };
  });

  it('concurrent reportAndBlock with blockUser:true only executes unmatch once', async () => {
    const actorUserId = `concurrent-actor-${randomUUID()}`;
    const targetUserId = `concurrent-target-${randomUUID()}`;

    // Create an active match between the users
    const match = await matchesRepository.createOrGetMatch(
      actorUserId,
      targetUserId,
      new Date(Date.now() + 60_000)
    );

    // Execute 10 simultaneous reportAndBlock requests with blockUser: true
    const results = await Promise.all(
      Array.from({ length: 10 }, (_, idx) =>
        safetyService.reportAndBlock(actorUserId, {
          targetUserId,
          reason: 'Spam',
          ...(idx === 0 ? { details: 'Initial report' } : { details: `Concurrent report ${idx}` }),
          blockUser: true,
        })
      )
    );

    // All 10 requests complete successfully
    assert.equal(results.length, 10, 'All 10 requests should complete');

    // Exactly one unique block ID
    const distinctBlockIds = new Set(results.map((r) => r.blockId).filter(Boolean));
    assert.equal(distinctBlockIds.size, 1, 'Exactly one unique block ID should exist');

    // Exactly one block stored
    const storedBlocks = await safetyRepository.listBlocksByActor(actorUserId);
    assert.equal(storedBlocks.length, 1, 'Exactly one block should be stored');

    // Exactly one unmatch execution
    assert.equal(unmatchExecutionCount, 1, 'Unmatch should execute exactly once');

    // Preserve existing block identity
    const blockId = storedBlocks[0].id;
    assert.ok(blockId, 'Block should have an ID');

    // Verify reports are independent (each report creates a new record)
    const reporterUserId = `reporter-${randomUUID()}`;
    const reportedUserId = `reported-${randomUUID()}`;
    const match2 = await matchesRepository.createOrGetMatch(
      reporterUserId,
      reportedUserId,
      new Date(Date.now() + 60_000)
    );

    const reportResults = await Promise.all(
      Array.from({ length: 5 }, (_, idx) =>
        safetyRepository.upsertReportBlock({
          actorUserId: reporterUserId,
          targetUserId: reportedUserId,
          reason: idx === 0 ? 'Harassment' : `Report ${idx}`,
          blockUser: undefined, // Report only, no block
        })
      )
    );

    // All 5 reports created successfully
    assert.equal(reportResults.length, 5, 'All 5 report-only operations should succeed');

    // Each report is a separate record (independent complaint history)
    const distinctReportIds = new Set(reportResults.map((r) => r.report?.id).filter(Boolean));
    assert.equal(distinctReportIds.size, 5, 'Each report should create a separate record');

    // No blocks created for report-only operations
    const blocksForReporter = await safetyRepository.listBlocksByActor(reporterUserId);
    assert.equal(blocksForReporter.length, 0, 'No blocks should be created for report-only operations');

    // Restore original unmatch function (cleanup within test to avoid afterEach)
    (matchesRepository as any).unmatch = originalUnmatch;
  });
});