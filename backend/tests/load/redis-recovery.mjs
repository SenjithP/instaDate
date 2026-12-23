// Dedicated, disposable local Redis only. Each worker has independent app state.
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import express from 'express';

const url = new URL(process.env.TEST_REDIS_URL || 'redis://invalid');
assert.ok(url.protocol === 'redis:' && url.hostname === '127.0.0.1',
  'Set TEST_REDIS_URL to a disposable redis://127.0.0.1:port instance');

if (!isMainThread) {
  Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: '', REDIS_URL: url.href,
    AUTH_MOCK_MODE: 'true', JWT_ACCESS_SECRET: randomUUID(), JWT_REFRESH_SECRET: randomUUID() });
  const { initCacheAsync, getRedisClient, cache } = await import('../../src/config/cache.ts');
  await initCacheAsync();
  const client = getRedisClient();
  assert.ok(client, 'Redis unavailable');
  const { createRateLimiters } = await import('../../src/middlewares/rateLimiter.ts');
  const { initSocketServer, closeSocketServer } = await import('../../src/realtime/socket.ts');
  const app = express();
  app.use(createRateLimiters().generalLimiter);
  app.get('/', (_, res) => res.sendStatus(200));
  const server = createServer(app);
  const hub = await initSocketServer(server);
  hub.on(workerData, ack => ack(workerData));
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  parentPort.on('message', async command => {
    if (command === 'reconnect') {
      const ready = once(client, 'ready');
      client.disconnect(true);
      await ready;
    } else if (command === 'broadcast') {
      assert.deepEqual(await hub.serverSideEmitWithAck(workerData), [workerData]);
    } else if (command === 'close') {
      await closeSocketServer();
      await cache.close();
      parentPort.close();
      return;
    }
    parentPort.postMessage('ok');
  });
  parentPort.postMessage('http://127.0.0.1:' + server.address().port);
} else {
  const id = randomUUID();
  const workers = [0, 1].map(() => new Worker(new URL(import.meta.url), { workerData: id }));
  const abort = AbortSignal.timeout(45000);
  const receive = async worker => (await once(worker, 'message', { signal: abort }))[0];
  async function command(worker, name) {
    worker.postMessage(name);
    assert.equal(await receive(worker), 'ok');
  }
  try {
    const endpoints = await Promise.all(workers.map(receive));
    await command(workers[0], 'broadcast');
    for (let i = 0; i < 242; i++) {
      if (i === 120) await command(workers[0], 'reconnect');
      const response = await fetch(endpoints[i % 2], {
        headers: { Authorization: 'Bearer ' + id }, signal: abort,
      });
      await response.arrayBuffer();
      assert.equal(response.status, i < 240 ? 200 : 429);
    }
    await command(workers[1], 'broadcast');
    await Promise.all(workers.map(async worker => {
      worker.postMessage('close');
      assert.deepEqual(await once(worker, 'exit', { signal: abort }), [0]);
    }));
    console.log('QA PASS shared rate limit, cache reconnect and bidirectional adapter delivery');
  } finally {
    await Promise.all(workers.map(worker => worker.terminate()));
  }
}
