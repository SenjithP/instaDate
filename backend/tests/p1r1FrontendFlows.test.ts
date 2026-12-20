import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  canAccessExistingAccountTab,
  isCommunityRulesEligibilityError,
  resolveAuthenticatedEntryRoute,
  resolveDiscoveryActionGate,
  resolvePostBasicProfileRoute,
  resolvePostRulesAcceptRoute,
  shouldRequireCommunityRules,
  submitCommunityRulesAcceptance,
} from '../../frontend/src/utils/communityRulesFlow.js';
import {
  executeWithdrawInterest,
  pruneExpiredPendingInterests,
  reconcilePendingInterestsFromServer,
  removePendingInterestById,
  removePendingInterestByPeerId,
  upsertPendingInterest,
  type PendingInterestState,
} from '../../frontend/src/utils/interestWithdrawal.js';

describe('P1-R1 Frontend Flows — Community Rules Recovery & Multi-Interest Withdrawal', () => {
  it('routes new and existing completed accounts accurately without redirect loops or repeated onboarding', () => {
    // New adult without acceptance reaches /community-rules after basic details
    assert.equal(shouldRequireCommunityRules({ communityRulesAcceptedAt: undefined }), true);
    assert.equal(resolvePostBasicProfileRoute({ communityRulesAcceptedAt: undefined }), '/community-rules');
    assert.equal(
      resolveAuthenticatedEntryRoute({
        user: { communityRulesAcceptedAt: undefined },
        isOnboardingComplete: false,
        isPhotoVerified: false,
        onboardingStep: 'PROFILE_BASIC_COMPLETED',
      }),
      '/community-rules'
    );
    // New adult accepts and continues onboarding to /media-prompts
    assert.equal(
      resolvePostRulesAcceptRoute({
        isOnboardingComplete: false,
        onboardingStep: 'PROFILE_BASIC_COMPLETED',
      }),
      '/media-prompts'
    );

    // Existing completed account WITHOUT acceptance keeps access to Home, Chats, and Profile
    assert.equal(
      resolveAuthenticatedEntryRoute({
        user: { communityRulesAcceptedAt: undefined },
        isOnboardingComplete: true,
        isPhotoVerified: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
      }),
      '/home'
    );
    assert.equal(
      canAccessExistingAccountTab({
        user: { communityRulesAcceptedAt: undefined },
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
        tab: 'chats',
      }),
      true
    );
    assert.equal(
      canAccessExistingAccountTab({
        user: { communityRulesAcceptedAt: undefined },
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
        tab: 'profile',
      }),
      true
    );
    // Attempting discovery with missing acceptance gates to /community-rules
    assert.equal(resolveDiscoveryActionGate({ communityRulesAcceptedAt: undefined }), '/community-rules');
    assert.equal(
      canAccessExistingAccountTab({
        user: { communityRulesAcceptedAt: undefined },
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
        tab: 'radar',
      }),
      false
    );
    // Existing completed account accepts and returns to /home (not forced through media/photo again!)
    assert.equal(
      resolvePostRulesAcceptRoute({
        isOnboardingComplete: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
      }),
      '/home'
    );
    assert.equal(
      resolveDiscoveryActionGate({ communityRulesAcceptedAt: '2026-12-13T10:00:00.000Z' }),
      null
    );

    // Completed account WITH prior acceptance goes straight to /home
    assert.equal(
      resolveAuthenticatedEntryRoute({
        user: { communityRulesAcceptedAt: '2026-12-13T10:00:00.000Z' },
        isOnboardingComplete: true,
        isPhotoVerified: true,
        onboardingStep: 'ONBOARDING_COMPLETED',
      }),
      '/home'
    );

    // API rejection detection for missing community rules
    assert.equal(isCommunityRulesEligibilityError({ code: 'COMMUNITY_RULES_REQUIRED' }), true);
    assert.equal(
      isCommunityRulesEligibilityError({
        code: 'PREREQUISITES_INCOMPLETE',
        details: { missing: ['communityRules'] },
      }),
      true
    );
    assert.equal(
      isCommunityRulesEligibilityError({
        code: 'PREREQUISITES_INCOMPLETE',
        details: { missing: ['emergencyContact'] },
      }),
      false
    );
  });

  it('prevents duplicate community rules submissions and never grants acceptance on failure', async () => {
    let calls = 0;
    const dup = await submitCommunityRulesAcceptance({
      isSubmitting: true,
      acceptFn: async () => {
        calls += 1;
      },
    });
    assert.equal(dup.ok, false);
    assert.equal((dup as { skippedDuplicate?: boolean }).skippedDuplicate, true);
    assert.equal(calls, 0);

    const fail = await submitCommunityRulesAcceptance({
      isSubmitting: false,
      acceptFn: async () => {
        throw new Error('Network error');
      },
    });
    assert.equal(fail.ok, false);
    assert.equal((fail as { errorMessage?: string }).errorMessage, 'Network error');

    const ok = await submitCommunityRulesAcceptance({
      isSubmitting: false,
      acceptFn: async () => {
        calls += 1;
      },
    });
    assert.equal(ok.ok, true);
    assert.equal(calls, 1);
  });

  it('maintains independent state for multiple pending interests (B & C) across send, withdraw, match, expiry, and restore', async () => {
    const now = 1_700_000_000_000;
    const itemB: PendingInterestState = {
      id: 'int-B',
      toUserId: 'user-B',
      toName: 'User B',
      expiresAt: new Date(now + 5 * 60_000).toISOString(),
    };
    const itemC: PendingInterestState = {
      id: 'int-C',
      toUserId: 'user-C',
      toName: 'User C',
      expiresAt: new Date(now + 14 * 60_000).toISOString(),
    };

    // Sending to B then C keeps both independently accessible
    let list: PendingInterestState[] = [];
    list = upsertPendingInterest(list, itemB, now);
    list = upsertPendingInterest(list, itemC, now);
    assert.equal(list.length, 2);

    // Unrelated match_created preserves both B and C
    const afterUnrelatedMatch = removePendingInterestByPeerId(list, 'user-Z');
    assert.equal(afterUnrelatedMatch.length, 2);

    // Match with B clears only B while C remains pending
    const afterMatchB = removePendingInterestByPeerId(list, 'user-B');
    assert.deepEqual(afterMatchB.map((x) => x.id), ['int-C']);

    // Expiry of B (at +6m) preserves C (expires at +14m)
    const afterExpiryB = pruneExpiredPendingInterests(list, now + 6 * 60_000);
    assert.deepEqual(afterExpiryB.map((x) => x.id), ['int-C']);

    // Withdrawing B removes only B and preserves C
    const withdrawB = await executeWithdrawInterest({
      pendingInterest: itemB,
      isWithdrawing: false,
      withdrawFn: async () => ({ status: 'WITHDRAWN' }),
    });
    assert.equal(withdrawB.kind, 'WITHDRAWN');
    const afterWithdrawB = removePendingInterestById(list, 'int-B');
    assert.deepEqual(afterWithdrawB.map((x) => x.id), ['int-C']);

    // Failed withdrawal of B preserves both records
    const failB = await executeWithdrawInterest({
      pendingInterest: itemB,
      isWithdrawing: false,
      withdrawFn: async () => {
        throw new Error('Request timed out');
      },
    });
    assert.equal(failB.kind, 'RETRYABLE_ERROR');
    assert.equal(failB.clearPending, false);
    assert.equal(list.length, 2);

    // Server restoration filters out expired items and preserves active ones
    const restored = reconcilePendingInterestsFromServer(
      [
        itemB,
        itemC,
        {
          id: 'int-expired',
          toUserId: 'user-E',
          toName: 'Expired',
          expiresAt: new Date(now - 1000).toISOString(),
        },
      ],
      now
    );
    assert.deepEqual(restored.map((x) => x.id), ['int-B', 'int-C']);
  });
});
