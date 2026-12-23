import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import type { Request } from 'express';
import { env } from '../src/config/env.js';
import { canReadDiagnostics } from '../src/routes/health.routes.js';
import { shouldSendNotification } from '../src/services/notificationPreferences.service.js';
import { authService } from '../src/modules/auth/auth.service.js';
import { createApp } from '../src/server.js';
import { once } from 'node:events';

test('only token rotation supports recovery, explicit logout is terminal immediately', async () => {
  const login = await authService.registerWithEmail({
    email: randomUUID() + '@example.invalid', password: randomUUID() + 'Aa1!',
  }, {});
  const original = login.tokens.refreshToken;
  const next = await authService.refreshSession(original, {});
  const recovered = await authService.refreshSession(original, {});
  assert.equal(recovered.tokens.refreshToken, next.tokens.refreshToken);
  await authService.logout(login.user.id, next.tokens.refreshToken);
  await assert.rejects(authService.refreshSession(next.tokens.refreshToken, {}), { code: 'SESSION_REVOKED' });
  await assert.rejects(authService.refreshSession(original, {}), { code: 'TOKEN_REUSE_DETECTED' });
});

test('render diagnostics accept only fixed categories, Apple requires a token', async () => {
  const server = createApp().listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    assert.ok(address && typeof address !== 'string');
    const post = (path: string, body: object) => fetch('http://127.0.0.1:' + address.port + '/api/v1/' + path, {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
    });
    const event = { platform: 'ios', event: 'screen_render_failed', version: '1.0.0' };
    assert.equal((await post('app-version/client-error', event)).status, 204);
    for (const response of [await post('app-version/client-error', { ...event, message: 'extra' }),
      await post('auth/apple', {})]) {
      assert.ok([400, 422].includes(response.status));
    }
  } finally {
    server.close();
  }
});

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
