// Run from backend with node --import tsx tests/load/release1.mjs.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { MongoMemoryServer } from 'mongodb-memory-server';
import mongoose from 'mongoose';
import { io } from '../../../frontend/node_modules/socket.io-client/build/esm/index.js';

Object.assign(process.env, {
  NODE_ENV: 'test', REDIS_URL: '', AUTH_MOCK_MODE: 'false',
  CORS_ORIGINS: 'http://127.0.0.1:8081',
});
const db = await MongoMemoryServer.create({
  binary: { version: process.env.MONGOMS_VERSION || '8.3.16' },
  instance: { ip: '127.0.0.1' },
});
const sockets = [];
let server, realtime;
async function batch(name, n, concurrency, run, expected, pace = 0) {
  const durations = [], counts = {};
  const start = performance.now();
  let next = 0;
  await Promise.all(Array.from({ length: concurrency }, async (_, worker) => {
    while (next < n) {
      next++;
      if (pace) await delay(pace);
      const before = performance.now();
      let status;
      try { status = await run(worker); } catch { status = 'error'; }
      durations.push(performance.now() - before);
      counts[status] = (counts[status] || 0) + 1;
    }
  }));
  const seconds = (performance.now() - start) / 1000;
  durations.sort((a, b) => a - b);
  const percentile = p => Math.round(durations[Math.ceil(p * n) - 1] * 10) / 10;
  console.log('QA', JSON.stringify({ name, counts, concurrency, opsPerSec: +(n / seconds).toFixed(2),
    p95ms: percentile(.95), p99ms: percentile(.99) }));
  assert.deepEqual(counts, expected);
}

try {
  process.env.MONGODB_URI = db.getUri();
  const { createApp } = await import('../../src/server.ts');
  realtime = await import('../../src/realtime/socket.ts');
  const { authService } = await import('../../src/modules/auth/auth.service.ts');
  await mongoose.connect(process.env.MONGODB_URI, { maxPoolSize: 10 });
  server = createServer(createApp());
  await realtime.initSocketServer(server);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const url = 'http://127.0.0.1:' + server.address().port;
  async function register() {
    const session = await authService.registerWithEmail({
      email: randomUUID() + '@example.invalid', password: randomUUID() + 'Qa1!',
    }, {});
    return session.tokens.accessToken;
  }
  async function request(token) {
    const response = await fetch(url + (token ? '/api/v1/auth/me' : '/health/live'), {
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      signal: AbortSignal.timeout(5000),
    });
    await response.arrayBuffer();
    return response.status;
  }
  const token = await register();
  await batch('live', 400, 16, () => request(), { 200: 400 });
  await batch('socket', 20, 20, () => new Promise(resolve => {
    const socket = io(url, { auth: { token }, transports: ['websocket'],
      reconnection: false, forceNew: true, timeout: 5000 });
    sockets.push(socket);
    socket.once('connect', () => resolve('connected'));
    socket.once('connect_error', () => resolve('error'));
  }), { connected: 20 });
  await batch('me', 200, 8, () => request(token), { 200: 200 });
  await batch('limit', 50, 1, () => request(token), { 200: 40, 429: 10 });
  await batch('mongoPing', 200, 8, async () => (await mongoose.connection.db.admin().ping()).ok, { 1: 200 });
  const users = await Promise.all(Array.from({ length: 8 }, register));
  await batch('paced reads', 240, 8, i => request(users[i]), { 200: 240 }, 1000);
  assert.equal(sockets.filter(s => s.connected).length, 20);
  console.log('QA PASS');
} finally {
  for (const socket of sockets) socket.disconnect();
  await realtime?.closeSocketServer();
  server?.close();
  await mongoose.disconnect();
  await db.stop();
}
