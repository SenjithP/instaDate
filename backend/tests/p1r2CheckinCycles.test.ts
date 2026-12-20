import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { runMeetupCheckinSweep } from '../src/jobs/proximityJobs.js';
import { dateModeSessionRepository } from '../src/modules/dates/dateModeSession.repository.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { meetupsRepository } from '../src/modules/meetups/meetups.repository.js';
import { meetupsService } from '../src/modules/meetups/meetups.service.js';
import { DateModeCheckinSyncController } from '../../frontend/src/utils/dateModeCheckinSync.js';

let mongoServer: MongoMemoryServer;

async function setupActiveDateMode(tag: string) {
  const userA = `${tag}-A-${Date.now()}`;
  const userB = `${tag}-B-${Date.now()}`;
  const match = await matchesRepository.createOrGetMatch(userA, userB);
  const p1 = await meetupsService.confirm(userA, {
    matchId: match.id,
    venueId: 'v1',
    venueName: 'Third Wave Coffee',
    lat: 12.9716,
    lng: 77.5946,
  });
  const confirmed = await meetupsService.confirm(userB, {
    matchId: match.id,
    venueId: 'v1',
    venueName: 'Third Wave Coffee',
    lat: 12.9716,
    lng: 77.5946,
    version: p1.version,
  });
  const active = await meetupsService.startDateMode(confirmed.id, userA);
  return { userA, userB, match, meetup: active };
}

describe('P1-R2 (1.1) — Independent Recurring Participant Check-Ins', () => {
  it('enforces independent per-participant cycles, preserves history, prevents old ALL_GOOD carryover, and is sweep-idempotent (mock)', async () => {
    const { userA, userB, meetup } = await setupActiveDateMode('chk-mock');

    assert.equal(meetup.checkinCycleNumber, 1);
    assert.equal(meetup.participantCheckIns?.[userA]?.status, 'PENDING');
    assert.equal(meetup.participantCheckIns?.[userB], undefined);
    const meetupForB = await meetupsService.getMeetup(meetup.id, userB);
    assert.equal(meetupForB.participantCheckIns?.[userB]?.status, 'PENDING');

    // A answers ALL_GOOD; B does not answer
    await meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD', cycleNumber: 1 });
    const afterA = await meetupsRepository.findById(meetup.id);
    assert.equal(afterA?.participantCheckIns?.[userA]?.status, 'ALL_GOOD');
    assert.equal(afterA?.participantCheckIns?.[userB]?.status, 'PENDING');

    // Sweep before due time does NOT mark B unanswered
    const beforeDue = new Date(afterA!.nextCheckinAt!.getTime() - 1000);
    await runMeetupCheckinSweep(beforeDue);
    const stillPending = await meetupsRepository.findById(meetup.id);
    assert.equal(stillPending?.checkinCycleNumber, 1);
    assert.equal(stillPending?.participantCheckIns?.[userB]?.status, 'PENDING');

    // Sweep at due time advances to cycle 2: A=ALL_GOOD & B=UNANSWERED in history, fresh PENDING for both in cycle 2
    const due1 = new Date(afterA!.nextCheckinAt!.getTime() + 1);
    const [s1, s2] = await Promise.all([
      runMeetupCheckinSweep(due1),
      runMeetupCheckinSweep(due1),
    ]);
    assert.equal(s1.dueCount + s2.dueCount, 1);

    const cycle2 = await meetupsRepository.findById(meetup.id);
    assert.equal(cycle2?.checkinCycleNumber, 2);
    assert.equal(cycle2?.participantCheckIns?.[userA]?.status, 'PENDING');
    assert.equal(cycle2?.participantCheckIns?.[userB]?.status, 'PENDING');
    assert.equal(cycle2?.checkinHistory?.find((h) => h.cycleNumber === 1 && h.userId === userA)?.status, 'ALL_GOOD');
    assert.equal(cycle2?.checkinHistory?.find((h) => h.cycleNumber === 1 && h.userId === userB)?.status, 'UNANSWERED');

    // Delayed response for cycle 1 must be rejected
    await assert.rejects(
      () => meetupsService.checkin(meetup.id, userB, { status: 'ALL_GOOD', cycleNumber: 1 }),
      (e: any) => e?.code === 'STALE_CHECKIN_CYCLE'
    );

    // Cycle 2: A=NEED_HELP, B=ALL_GOOD simultaneously; NEED_HELP cannot be overwritten
    await Promise.all([
      meetupsService.checkin(meetup.id, userA, { status: 'NEED_HELP', cycleNumber: 2 }),
      meetupsService.checkin(meetup.id, userB, { status: 'ALL_GOOD', cycleNumber: 2 }),
    ]);
    await meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD', cycleNumber: 2 });
    const afterCycle2 = await meetupsRepository.findById(meetup.id);
    assert.equal(afterCycle2?.participantCheckIns?.[userA]?.status, 'NEED_HELP');
    assert.equal(afterCycle2?.participantCheckIns?.[userB]?.status, 'ALL_GOOD');

    // Unauthorized user rejected
    await assert.rejects(
      () => meetupsService.checkin(meetup.id, 'intruder', { status: 'ALL_GOOD' }),
      (e: any) => e?.code === 'FORBIDDEN'
    );

    // Ending session stops future sweep processing
    await meetupsService.end(meetup.id, userA, { reachedHomeSafely: true });
    const afterEnd = await meetupsRepository.findById(meetup.id);
    assert.equal(afterEnd?.status, 'COMPLETED');
    const dueAfterEnd = await runMeetupCheckinSweep(new Date(due1.getTime() + 60 * 60_000));
    assert.equal(dueAfterEnd.dueCount, 0);
  });

  it('rejects unbound ALL_GOOD (missing cycleNumber), future cycleNumber, and Cycle 1 replay during Cycle 2', async () => {
    const { userA, userB, meetup } = await setupActiveDateMode('chk-replay');

    // Missing cycleNumber for ALL_GOOD rejected
    await assert.rejects(
      () => meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD' }),
      (e: any) => e?.code === 'CHECKIN_CYCLE_REQUIRED'
    );

    // Future cycleNumber rejected
    await assert.rejects(
      () => meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD', cycleNumber: 99 }),
      (e: any) => e?.code === 'STALE_CHECKIN_CYCLE'
    );

    // Cycle 1 ALL_GOOD accepted; duplicate same-cycle submission is safe/idempotent
    await meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD', cycleNumber: 1 });
    await meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD', cycleNumber: 1 });

    // Advance to Cycle 2
    const due1 = new Date(meetup.nextCheckinAt!.getTime() + 1);
    await runMeetupCheckinSweep(due1);

    // Replay Cycle 1 (with cycleNumber:1) AND unbound ALL_GOOD (no cycleNumber) -> both rejected
    await assert.rejects(
      () => meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD', cycleNumber: 1 }),
      (e: any) => e?.code === 'STALE_CHECKIN_CYCLE'
    );
    await assert.rejects(
      () => meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD' }),
      (e: any) => e?.code === 'CHECKIN_CYCLE_REQUIRED'
    );

    // Cycle 2 remains PENDING for both participants (each sees only their own)
    const restoredA = await meetupsService.getMeetup(meetup.id, userA);
    const restoredB = await meetupsService.getMeetup(meetup.id, userB);
    assert.equal(restoredA.checkinCycleNumber, 2);
    assert.equal(restoredA.participantCheckIns?.[userA]?.status, 'PENDING');
    assert.equal(restoredB.participantCheckIns?.[userB]?.status, 'PENDING');

    // Independent urgent NEED_HELP without cycleNumber still succeeds
    const urgent = await meetupsService.checkin(meetup.id, userB, { status: 'NEED_HELP' });
    assert.equal(urgent.sosRecommended, true);
  });

  it('keeps NEED_HELP accessible when client cycleNumber is stale, syncs frontend controller across socket/reconnect/foreground, and prevents duplicate SOS', async () => {
    const { userA, userB, meetup } = await setupActiveDateMode('chk-sync');
    let sosCalls = 0;

    const controller = new DateModeCheckinSyncController({
      getMeetup: (id) => meetupsService.getMeetup(id, userA) as any,
      checkinMeetup: (id, status, cycleNumber) =>
        meetupsService.checkin(id, userA, { status, ...(cycleNumber !== undefined ? { cycleNumber } : {}) }) as any,
      onSosRequested: async () => {
        sosCalls += 1;
        return { sosEventId: `sos-${sosCalls}` };
      },
    });
    controller.setSession(meetup.id, userA);

    // 1. Opens with authoritative cycle 1 (unknown null before load)
    assert.equal(controller.getState().activeCycleNumber, null);
    await controller.refreshAuthoritativeState();
    assert.equal(controller.getState().activeCycleNumber, 1);

    // Confirm ALL_GOOD in Cycle 1
    const c1Good = await controller.submitAllGood();
    assert.equal(c1Good.ok, true);
    assert.ok(controller.getState().checkinMessage?.includes('Checked in!'));

    // 2. Old/other meetup socket event is ignored
    assert.equal(
      controller.handleSocketCheckinDue({ meetupId: 'other-meetup', cycleNumber: 9 }),
      null
    );
    assert.equal(controller.getState().activeCycleNumber, 1);

    // 3. Server advances to Cycle 2 while frontend still holds Cycle 1
    const due1 = new Date(meetup.nextCheckinAt!.getTime() + 1);
    await runMeetupCheckinSweep(due1);

    // Scenario A: frontend temporarily still holds cycle 1; old ALL_GOOD is rejected and refreshes to cycle 2 without silent replay
    const staleAllGood = await controller.submitAllGood();
    assert.equal(staleAllGood.ok, false);
    if (!staleAllGood.ok) {
      assert.equal(staleAllGood.reason, 'STALE_CYCLE');
    }
    assert.equal(controller.getState().activeCycleNumber, 2);
    assert.ok(controller.getState().checkinMessage?.includes('new safety check-in cycle'));

    // Verify backend did NOT record ALL_GOOD for userA in Cycle 2
    const afterStale = await meetupsService.getMeetup(meetup.id, userA);
    assert.equal(afterStale.checkinCycleNumber, 2);
    assert.equal(afterStale.participantCheckIns?.[userA]?.status, 'PENDING');

    // 4. Socket meetup_checkin_due for Cycle 3 clears previous ALL_GOOD feedback
    const due2 = new Date(afterStale.nextCheckinAt!.getTime() + 1);
    await runMeetupCheckinSweep(due2);
    await controller.handleSocketCheckinDue({ meetupId: meetup.id, cycleNumber: 3 });
    assert.equal(controller.getState().activeCycleNumber, 3);
    assert.equal(controller.getState().checkinMessage, null);

    // 5. Missed socket event recovered via reconnect & foreground refresh
    const due3 = new Date((await meetupsService.getMeetup(meetup.id, userA)).nextCheckinAt!.getTime() + 1);
    await runMeetupCheckinSweep(due3);
    await controller.handleSocketReconnect();
    assert.equal(controller.getState().activeCycleNumber, 4);
    await controller.handleAppForeground();
    assert.equal(controller.getState().activeCycleNumber, 4);

    // 6. Direct backend NEED_HELP with stale cycleNumber:1 succeeds on authoritative cycle 4
    const staleHelp = await meetupsService.checkin(meetup.id, userB, {
      status: 'NEED_HELP',
      cycleNumber: 1,
    });
    assert.equal(staleHelp.sosRecommended, true);
    assert.equal(staleHelp.meetup.checkinCycleNumber, 4);
    assert.equal(staleHelp.meetup.participantCheckIns?.[userB]?.status, 'NEED_HELP');

    // 7. Controller NEED_HELP triggers SOS once; repeated tap does NOT duplicate SOS
    const help1 = await controller.submitNeedHelp();
    assert.equal(help1.checkinRecorded, true);
    assert.equal(help1.sosTriggered, true);
    assert.equal(help1.duplicatePrevented, false);

    const help2 = await controller.submitNeedHelp();
    assert.equal(help2.sosTriggered, false);
    assert.equal(help2.duplicatePrevented, true);
    assert.equal(sosCalls, 1);

    // 8. Fallback when ordinary check-in state refresh/API fails: NEED_HELP still triggers SOS
    const offlineController = new DateModeCheckinSyncController({
      getMeetup: async () => {
        throw new Error('Offline');
      },
      checkinMeetup: async () => {
        throw new Error('Offline');
      },
      onSosRequested: async () => {
        sosCalls += 1;
        return { sosEventId: `sos-${sosCalls}` };
      },
    });
    offlineController.setSession(meetup.id, userA);
    const offlineAllGood = await offlineController.submitAllGood();
    assert.equal(offlineAllGood.ok, false);
    if (!offlineAllGood.ok) {
      assert.equal(offlineAllGood.reason, 'STATE_UNAVAILABLE');
    }
    const offlineHelp = await offlineController.submitNeedHelp();
    assert.equal(offlineHelp.checkinRecorded, false);
    assert.equal(offlineHelp.sosTriggered, true);
    assert.equal(sosCalls, 2);

    controller.dispose();
    offlineController.dispose();
  });

  describe('Real MongoDB DateModeSession & Meetup Cycle Consistency', () => {
    before(async () => {
      mongoServer = await MongoMemoryServer.create();
      await mongoose.connect(mongoServer.getUri());
    });

    after(async () => {
      await mongoose.disconnect();
      await mongoServer.stop();
    });

    it('creates independent cycle entries in DateModeSession and advances cycles atomically in MongoDB', async () => {
      const { userA, userB, meetup } = await setupActiveDateMode('chk-mongo');

      await meetupsService.checkin(meetup.id, userA, { status: 'ALL_GOOD', cycleNumber: 1 });
      const due1 = new Date(meetup.nextCheckinAt!.getTime() + 10);
      await runMeetupCheckinSweep(due1);

      const session = await dateModeSessionRepository.findById(meetup.dateModeSessionId!);
      assert.ok(session);
      assert.equal(session.currentCycleNumber, 2);

      const c1A = session.checkIns.find((c) => c.cycleNumber === 1 && c.userId === userA);
      const c1B = session.checkIns.find((c) => c.cycleNumber === 1 && c.userId === userB);
      const c2A = session.checkIns.find((c) => c.cycleNumber === 2 && c.userId === userA);
      const c2B = session.checkIns.find((c) => c.cycleNumber === 2 && c.userId === userB);

      assert.equal(c1A?.status, 'ALL_GOOD');
      assert.equal(c1B?.status, 'UNANSWERED');
      assert.equal(c2A?.status, 'PENDING');
      assert.equal(c2B?.status, 'PENDING');
    });
  });
});
