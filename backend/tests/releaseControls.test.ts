import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { Request } from 'express';
import { env } from '../src/config/env.js';
import { canReadDiagnostics } from '../src/routes/health.routes.js';
import { shouldSendNotification } from '../src/services/notificationPreferences.service.js';

test('production diagnostics require an explicitly configured monitoring token', () => {
  const original = { isProduction: env.isProduction, MONITORING_TOKEN: env.MONITORING_TOKEN };
  const check = (authorization?: string) => canReadDiagnostics({ headers: { authorization } } as Request);
  const token = randomUUID();
  try {
    Object.assign(env, { isProduction: true, MONITORING_TOKEN: undefined });
    assert.equal(check(), false);
    Object.assign(env, { MONITORING_TOKEN: token });
    assert.equal(check(), false);
    assert.equal(check('Bearer ' + randomUUID()), false);
    assert.equal(check('Bearer ' + token), true);
  } finally {
    Object.assign(env, original);
  }
});

test('missing and partial settings suppress social notifications without suppressing SOS', () => {
  const active = { isActive: true, pushToken: 'test' };
  type Recipient = Parameters<typeof shouldSendNotification>[0];
  const partial = { ...active, settings: { notifications: { messages: true } } } as Recipient;
  for (const category of ['matches', 'invites', 'messages', 'promotions'] as const) {
    assert.equal(shouldSendNotification(active as Recipient, category), false);
    assert.equal(shouldSendNotification(partial, category), category === 'messages');
  }
  assert.equal(shouldSendNotification(active as Recipient, 'emergency'), true);
  assert.equal(shouldSendNotification({ ...active, isActive: false } as Recipient, 'emergency'), false);
});
