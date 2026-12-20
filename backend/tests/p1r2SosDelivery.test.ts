import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { emergencyContactRepository } from '../src/modules/emergencyContact/emergencyContact.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import {
  resetAlertDispatcherForTests,
  setAlertDispatcherForTests,
  sosService,
} from '../src/modules/sos/sos.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { formatSosDeliveryFeedback } from '../../frontend/src/utils/sosDeliveryStatus.js';

describe('P1-R2 (1.13) — Truthful SOS Delivery & Frontend Feedback', () => {
  it('distinguishes NO_CONTACTS, DEV_LOGGED, SENT, and PROVIDER_FAILED without fabricating delivery or coordinates', async () => {
    const uNoContact = await userRepository.create({
      email: `sos-nocontact-${Date.now()}@test.com`,
      displayName: 'NoContact',
    });

    // 1. No emergency contact + missing GPS -> NO_CONTACTS, locationUnavailable=true
    const resNoContact = await sosService.trigger(uNoContact.id, {
      locationUnavailable: true,
    });
    assert.equal(resNoContact.deliveryStatus, 'NO_CONTACTS');
    assert.equal(resNoContact.alertDispatched, false);
    assert.equal(resNoContact.sosEvent.latestLat, undefined);
    assert.equal(resNoContact.sosEvent.latestLng, undefined);
    assert.equal(resNoContact.sosEvent.locationUnavailable, true);

    const fbNoContact = formatSosDeliveryFeedback({
      deliveryStatus: resNoContact.deliveryStatus,
      alertDispatched: resNoContact.alertDispatched,
      locationUnavailable: true,
    });
    assert.equal(fbNoContact.contactNotified, false);
    assert.ok(!fbNoContact.body.toLowerCase().includes('has been notified'));

    // 2. Development dispatcher -> DEV_LOGGED
    const uWithContact = await userRepository.create({
      email: `sos-dev-${Date.now()}@test.com`,
      displayName: 'WithContact',
    });
    const ec = await emergencyContactRepository.upsertForUser({
      userId: uWithContact.id,
      name: 'Trusted',
      phone: '+919900000010',
      relation: 'Friend',
      consentToken: 'tok-p1r2-1',
    });
    await emergencyContactRepository.confirmByToken(ec.consentToken!);

    const resDev = await sosService.trigger(uWithContact.id, { lat: 0, lng: 0 });
    assert.equal(resDev.deliveryStatus, 'DEV_LOGGED');
    assert.equal(resDev.sosEvent.latestLat, 0);
    assert.equal(resDev.sosEvent.latestLng, 0);

    const fbDev = formatSosDeliveryFeedback({
      deliveryStatus: resDev.deliveryStatus,
      alertDispatched: resDev.alertDispatched,
      locationUnavailable: false,
    });
    assert.equal(fbDev.contactNotified, false);

    // 3. Synthetic provider failure -> PROVIDER_FAILED, alertDispatched=false, event still recorded
    setAlertDispatcherForTests({
      async sendSosAlert() {
        throw new Error('SMS gateway timeout');
      },
      async sendSosCancelled() {},
    });
    const resFail = await sosService.trigger(uWithContact.id, { locationUnavailable: true });
    assert.equal(resFail.deliveryStatus, 'PROVIDER_FAILED');
    assert.equal(resFail.alertDispatched, false);
    assert.ok(resFail.sosEvent.id);

    const fbFail = formatSosDeliveryFeedback({
      deliveryStatus: resFail.deliveryStatus,
      alertDispatched: resFail.alertDispatched,
      locationUnavailable: true,
    });
    assert.equal(fbFail.contactNotified, false);

    // 4. Synthetic provider success -> SENT, alertDispatched=true
    setAlertDispatcherForTests({
      async sendSosAlert() {},
      async sendSosCancelled() {},
    });
    const resSent = await sosService.trigger(uWithContact.id, { locationUnavailable: true });
    assert.equal(resSent.deliveryStatus, 'SENT');
    assert.equal(resSent.alertDispatched, true);

    const fbSentNoGps = formatSosDeliveryFeedback({
      deliveryStatus: resSent.deliveryStatus,
      alertDispatched: resSent.alertDispatched,
      locationUnavailable: true,
    });
    assert.equal(fbSentNoGps.contactNotified, true);
    assert.ok(fbSentNoGps.body.toLowerCase().includes('unavailable'));

    // 5. Cancel SOS rejects further location updates
    await sosService.cancel(uWithContact.id, { sosId: resSent.sosEvent.id });
    await assert.rejects(
      () => sosService.updateLocation(resSent.sosEvent.id, uWithContact.id, { lat: 12.97, lng: 77.59 }),
      (e: any) => e?.code === 'SOS_INACTIVE'
    );

    resetAlertDispatcherForTests();
  });

  it('enforces truthful Safety Center SOS delivery outcomes across NO_CONTACTS, DEV_LOGGED, PROVIDER_FAILED, PARTIAL, and SENT', async () => {
    const u = await userRepository.create({
      email: `sc-sos-${Date.now()}@test.com`,
      displayName: 'SafetyCenterUser',
    });

    // 1. No trusted contacts -> NO_CONTACTS
    const scNoContacts = await safetyService.triggerSos(u.id, {});
    assert.equal(scNoContacts.deliveryStatus, 'NO_CONTACTS');
    assert.equal(scNoContacts.alertDispatched, false);
    assert.equal(scNoContacts.trustedContactsAlerted.length, 0);
    const fbNoContacts = formatSosDeliveryFeedback({
      deliveryStatus: scNoContacts.deliveryStatus,
      alertDispatched: scNoContacts.alertDispatched,
      locationUnavailable: true,
    });
    assert.equal(fbNoContacts.contactNotified, false);

    // Add 2 confirmed trusted contacts
    const tc1 = await safetyService.addTrustedContact(u.id, {
      name: 'Contact1',
      phone: '+919900000021',
      relation: 'Friend',
    });
    await safetyService.confirmTrustedContact(tc1.consentToken!);
    const tc2 = await safetyService.addTrustedContact(u.id, {
      name: 'Contact2',
      phone: '+919900000022',
      relation: 'Sibling',
    });
    await safetyService.confirmTrustedContact(tc2.consentToken!);

    // 2. Development dispatcher -> DEV_LOGGED, not SENT
    resetAlertDispatcherForTests();
    const scDev = await safetyService.triggerSos(u.id, {});
    assert.equal(scDev.deliveryStatus, 'DEV_LOGGED');
    assert.equal(scDev.alertDispatched, true);
    assert.equal(scDev.trustedContactsAlerted.length, 0);
    const fbDev = formatSosDeliveryFeedback({
      deliveryStatus: scDev.deliveryStatus,
      alertDispatched: scDev.alertDispatched,
      locationUnavailable: true,
    });
    assert.equal(fbDev.contactNotified, false);
    assert.ok(!fbDev.title.includes('SOS Sent'));

    // 3. Synthetic provider failure -> PROVIDER_FAILED
    setAlertDispatcherForTests({
      async sendSosAlert() {
        throw new Error('Provider down');
      },
      async sendSosCancelled() {},
    });
    const scFail = await safetyService.triggerSos(u.id, {});
    assert.equal(scFail.deliveryStatus, 'PROVIDER_FAILED');
    assert.equal(scFail.alertDispatched, false);
    assert.equal(scFail.failedCount, 2);

    // 4. Partial submission (1 succeeds, 1 fails) -> PARTIAL
    let callIdx = 0;
    setAlertDispatcherForTests({
      async sendSosAlert() {
        callIdx += 1;
        if (callIdx === 2) throw new Error('Second contact failed');
      },
      async sendSosCancelled() {},
    });
    const scPartial = await safetyService.triggerSos(u.id, {});
    assert.equal(scPartial.deliveryStatus, 'PARTIAL');
    assert.equal(scPartial.dispatchedCount, 1);
    assert.equal(scPartial.failedCount, 1);
    const fbPartial = formatSosDeliveryFeedback({
      deliveryStatus: scPartial.deliveryStatus,
      alertDispatched: scPartial.alertDispatched,
      locationUnavailable: true,
      dispatchedCount: scPartial.dispatchedCount,
      failedCount: scPartial.failedCount,
    });
    assert.ok(fbPartial.title.includes('Partial'));

    // 5. Synthetic provider success -> SENT
    setAlertDispatcherForTests({
      async sendSosAlert() {},
      async sendSosCancelled() {},
    });
    const scSent = await safetyService.triggerSos(u.id, {});
    assert.equal(scSent.deliveryStatus, 'SENT');
    assert.equal(scSent.dispatchedCount, 2);
    assert.equal(scSent.trustedContactsAlerted.length, 2);

    resetAlertDispatcherForTests();
  });

  it('reports exact per-recipient SOS identities across all partial/failure permutations, respects consent, and generates a working /sos/live/:token URL', async () => {
    const http = await import('node:http');
    const { createApp } = await import('../src/server.js');
    const { safetyRepository } = await import('../src/modules/safety/safety.repository.js');

    const u = await userRepository.create({
      email: `sc-perm-${Date.now()}@test.com`,
      displayName: 'PermutationUser',
    });

    const cARes = await safetyService.addTrustedContact(u.id, {
      name: 'ContactA',
      phone: '+919900000101',
      relation: 'Friend',
    });
    await safetyService.confirmTrustedContact(cARes.consentToken!);
    const cA = cARes.contact;

    const cBRes = await safetyService.addTrustedContact(u.id, {
      name: 'ContactB',
      phone: '+919900000102',
      relation: 'Sibling',
    });
    await safetyService.confirmTrustedContact(cBRes.consentToken!);
    const cB = cBRes.contact;

    const cCRes = await safetyService.addTrustedContact(u.id, {
      name: 'ContactC',
      phone: '+919900000103',
      relation: 'Parent',
    });
    await safetyService.confirmTrustedContact(cCRes.consentToken!);
    const cC = cCRes.contact;
    // Also add a REVOKED contact that must NEVER be alerted
    const mockContacts = (safetyRepository as any).mockContacts.get(u.id) as any[];
    mockContacts.push({
      id: 'revoked-contact-1',
      userId: u.id,
      name: 'RevokedContact',
      phoneE164: '+919900000199',
      consentStatus: 'REVOKED',
      createdAt: new Date(),
      updatedAt: new Date(),
    });

    const capturedUrls: string[] = [];
    const runPermutation = async (failPhones: Set<string>) => {
      capturedUrls.length = 0;
      setAlertDispatcherForTests({
        async sendSosAlert(params) {
          capturedUrls.push(params.liveTrackingUrl);
          if (failPhones.has(params.toPhone)) {
            throw new Error(`Simulated failure for ${params.toPhone}`);
          }
        },
        async sendSosCancelled() {},
      });
      return safetyService.triggerSos(u.id, {
        coordinates: { latitude: 12.9716, longitude: 77.5946 },
      });
    };

    try {
      // Scenario C / Perm 5: A fails, B & C succeed -> ONLY B and C returned
      const p5 = await runPermutation(new Set([cA.phone]));
      assert.equal(p5.deliveryStatus, 'PARTIAL');
      assert.equal(p5.dispatchedCount, 2);
      assert.equal(p5.failedCount, 1);
      assert.deepEqual(
        p5.trustedContactsAlerted.map((c) => c.name),
        ['ContactB', 'ContactC']
      );
      const fbP5 = formatSosDeliveryFeedback({
        deliveryStatus: p5.deliveryStatus,
        alertDispatched: p5.alertDispatched,
        locationUnavailable: false,
        dispatchedCount: p5.dispatchedCount,
        failedCount: p5.failedCount,
        alertedNames: p5.trustedContactsAlerted.map((c) => c.name),
      });
      assert.ok(fbP5.body.includes('ContactB, ContactC'));
      assert.ok(!fbP5.body.includes('ContactA'));

      // Perm 6: A succeeds, B fails, C succeeds
      const p6 = await runPermutation(new Set([cB.phone]));
      assert.deepEqual(
        p6.trustedContactsAlerted.map((c) => c.name),
        ['ContactA', 'ContactC']
      );

      // Perm 7: A & B succeed, C fails
      const p7 = await runPermutation(new Set([cC.phone]));
      assert.deepEqual(
        p7.trustedContactsAlerted.map((c) => c.name),
        ['ContactA', 'ContactB']
      );

      // Perm 2 (3-contact subset A fails, B fails -> C only):
      const pOnlyC = await runPermutation(new Set([cA.phone, cB.phone]));
      assert.equal(pOnlyC.deliveryStatus, 'PARTIAL');
      assert.deepEqual(
        pOnlyC.trustedContactsAlerted.map((c) => c.name),
        ['ContactC']
      );

      // Perm 8: All 3 fail -> PROVIDER_FAILED, none alerted
      const pAllFail = await runPermutation(new Set([cA.phone, cB.phone, cC.phone]));
      assert.equal(pAllFail.deliveryStatus, 'PROVIDER_FAILED');
      assert.equal(pAllFail.dispatchedCount, 0);
      assert.equal(pAllFail.failedCount, 3);
      assert.deepEqual(pAllFail.trustedContactsAlerted, []);

      // Perm 1: All 3 succeed -> SENT, RevokedContact excluded (count = 3)
      const pAllOk = await runPermutation(new Set());
      assert.equal(pAllOk.deliveryStatus, 'SENT');
      assert.equal(pAllOk.trustedContactsCount, 3);
      assert.deepEqual(
        pAllOk.trustedContactsAlerted.map((c) => c.name),
        ['ContactA', 'ContactB', 'ContactC']
      );

      // Verify generated liveTrackingUrl against actual local HTTP server
      assert.ok(capturedUrls.length === 3);
      const parsed = new URL(capturedUrls[0]!);
      assert.ok(parsed.pathname.startsWith('/sos/live/'), `Expected /sos/live/:token, got ${parsed.pathname}`);
      assert.equal(parsed.pathname.includes('/sos/safety-center/'), false);

      const app = createApp();
      const server = http.createServer(app);
      await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
      const port = (server.address() as { port: number }).port;

      try {
        const resLive = await fetch(`http://127.0.0.1:${port}${parsed.pathname}`);
        assert.equal(resLive.status, 200);
        const liveHtml = await resLive.text();
        assert.ok(liveHtml.includes('12.9716'));

        // Cancel via sosService -> immediately returns 410 Gone with zero coordinates
        await sosService.cancel(u.id, { sosId: pAllOk.sosEventId });
        const resCancelled = await fetch(`http://127.0.0.1:${port}${parsed.pathname}`);
        assert.equal(resCancelled.status, 410);
        const cancelledHtml = await resCancelled.text();
        assert.equal(cancelledHtml.includes('12.9716'), false);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      resetAlertDispatcherForTests();
    }
  });
});
