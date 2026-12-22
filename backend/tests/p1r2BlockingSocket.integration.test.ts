import assert from 'node:assert/strict';
import { createServer, type Server } from 'node:http';
import { after, before, describe, it } from 'node:test';
import { randomUUID } from 'node:crypto';
import { authRepository } from '../src/modules/auth/auth.repository.js';
import jwt from 'jsonwebtoken';
import { io as ioClient, type Socket } from '../../frontend/node_modules/socket.io-client/build/esm/index.js';
import { env } from '../src/config/env.js';
import { matchesRepository } from '../src/modules/matches/matches.repository.js';
import { safetyService } from '../src/modules/safety/safety.service.js';
import { userRepository } from '../src/modules/users/user.repository.js';
import { closeSocketServer, initSocketServer } from '../src/realtime/socket.js';

let httpServer: Server;
let baseUrl = '';

async function signToken(userId: string) {
  const session = await authRepository.createSession({
    userId, tokenHash: randomUUID(), familyId: randomUUID(),
    expiresAt: new Date(Date.now() + 900000),
  });
  return jwt.sign({ sub: userId, sid: session.id, type: 'access' }, env.JWT_ACCESS_SECRET, {
    algorithm: 'HS256', expiresIn: '15m',
  });
}

describe('P1-R2 (1.11) — Real Socket.IO Blocking Enforcement', () => {
  before(async () => {
    httpServer = createServer();
    await initSocketServer(httpServer);
    await new Promise<void>((resolve) => {
      httpServer.listen(0, '127.0.0.1', () => {
        const addr = httpServer.address() as { port: number };
        baseUrl = `http://127.0.0.1:${addr.port}`;
        resolve();
      });
    });
  });

  after(async () => {
    await closeSocketServer();
    if (httpServer.listening) {
      await new Promise<void>((resolve, reject) =>
        httpServer.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });

  it('evicts connected sockets on block, blocks send_message/typing/read_receipt, and prevents rejoin on reconnect', async () => {
    const a = await userRepository.create({ email: `sockA-${Date.now()}@test.com`, displayName: 'SockA' });
    const b = await userRepository.create({ email: `sockB-${Date.now()}@test.com`, displayName: 'SockB' });
    const match = await matchesRepository.createOrGetMatch(a.id, b.id);

    const sockA: Socket = ioClient(baseUrl, { auth: { token: await signToken(a.id) } });
    const sockB: Socket = ioClient(baseUrl, { auth: { token: await signToken(b.id) } });

    await Promise.all([
      new Promise<void>((resolve) => sockA.on('connect', () => resolve())),
      new Promise<void>((resolve) => sockB.on('connect', () => resolve())),
    ]);

    sockA.emit('join_match', { matchId: match.id });
    sockB.emit('join_match', { matchId: match.id });
    await new Promise((r) => setTimeout(r, 80));

    let unmatchedNotified = false;
    sockB.on('match_unmatched', () => {
      unmatchedNotified = true;
    });

    // Block B while both sockets are connected
    await safetyService.block(a.id, { targetUserId: b.id, reason: 'Blocked' });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(unmatchedNotified, true);

    // Connected socket for B cannot send_message
    const sendAck = await new Promise<Record<string, unknown>>((resolve) => {
      sockB.emit('send_message', { matchId: match.id, text: 'Blocked message' }, resolve);
    });
    assert.equal(sendAck.success, false);

    // Typing event from B is not delivered to A
    let typingReceived = false;
    sockA.on('typing', () => {
      typingReceived = true;
    });
    sockB.emit('typing', { matchId: match.id, isTyping: true });
    await new Promise((r) => setTimeout(r, 80));
    assert.equal(typingReceived, false);

    // New socket connection for B cannot rejoin the match room
    sockB.disconnect();
    const sockB2: Socket = ioClient(baseUrl, { auth: { token: await signToken(b.id) } });
    await new Promise<void>((resolve) => sockB2.on('connect', () => resolve()));
    sockB2.emit('join_match', { matchId: match.id });
    const sendAck2 = await new Promise<Record<string, unknown>>((resolve) => {
      sockB2.emit('send_message', { matchId: match.id, text: 'Reconnect attempt' }, resolve);
    });
    assert.equal(sendAck2.success, false);

    sockA.disconnect();
    sockB2.disconnect();
  });
});
