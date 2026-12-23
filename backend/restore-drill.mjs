// Run with node --import tsx restore-drill.mjs. Never connects to configured databases.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, rm, stat, readdir } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { DatePlanModel } from './src/modules/dates/datePlan.model.ts';
import { SharedDateLinkModel } from './src/modules/safety/sharedDateLink.model.ts';
import { AuthChallengeModel } from './src/modules/auth/authChallenge.model.ts';

const tools = process.env.MONGO_TOOLS_BIN ?? '';
const tool = (name, args) => promisify(execFile)(
  join(tools, name + (process.platform === 'win32' ? '.exe' : '')),
  [...args, '--quiet'], { timeout: 60000, windowsHide: true }
);
const dir = await mkdtemp(join(tmpdir(), 'meetnow-restore-'));
const archive = join(dir, 'snapshot.gz');
let src, dest;
const db = 'restore_drill';
// Model modules can import configuration. Prevent accidental use of real services.
Object.assign(process.env, { NODE_ENV: 'test', MONGODB_URI: '', REDIS_URL: '',
  JWT_ACCESS_SECRET: randomUUID(), JWT_REFRESH_SECRET: randomUUID(), AUTH_MOCK_MODE: 'true' });
const moduleRoot = new URL('./src/modules/', import.meta.url);
for (const folder of await readdir(moduleRoot, { withFileTypes: true })) {
  if (!folder.isDirectory()) continue;
  const dirUrl = new URL(folder.name + '/', moduleRoot);
  for (const file of await readdir(dirUrl)) {
    if (/\.models?\.ts$/.test(file)) await import(new URL(file, dirUrl).href);
  }
}
const models = Object.values(mongoose.models);
async function snapshot() {
  const result = {};
  for (const { collection } of models) {
    result[collection.name] = {
      docs: await collection.find({}).sort({ _id: 1 }).toArray(),
      indexes: (await collection.indexes()).sort((a, b) => a.name.localeCompare(b.name)),
    };
  }
  return result;
}
try {
  src = await MongoMemoryServer.create();
  await mongoose.connect(src.getUri(db));
  await Promise.all(models.map(m => m.init()));
  const when = new Date(Date.now() + 86400000);
  const plan = await DatePlanModel.create({
    matchId: 'restore-pair', users: ['a', 'b'], proposerId: 'a', activity: 'Walk',
    status: 'CANCELLED', scheduledFor: when, needsSync: true, legacySourceId: 'restore-invite',
    venue: { provider: 'google_places', externalId: 'restore-id', name: 'Restore fixture' },
  });
  await SharedDateLinkModel.create({
    matchId: plan.matchId, ownerUserId: 'a', shareId: 'drill', planId: String(plan._id),
    planVersion: 1, revokedAt: new Date(), ownerFirstName: 'A', matchFirstName: 'B',
    spotName: plan.venue.name, scheduledTime: when.toISOString(), expiresAt: when,
  });
  await AuthChallengeModel.create({ channel: 'email', target: 'restore@example.invalid',
    codeHash: 'restore-only', consumed: true, expiresAt: when });
  // Raw BSON markers exercise every other registered collection and its indexes.
  // These are transport checks, not schema or business validation.
  for (const { collection } of models) {
    if (await collection.countDocuments() === 0) {
      await collection.insertOne({ restoreProbe: collection.name, createdAt: new Date() });
    }
  }
  const before = await snapshot();
  await mongoose.disconnect();
  await tool('mongodump', ['--uri=' + src.getUri(db), '--archive=' + archive, '--gzip']);
  assert.ok((await stat(archive)).size);
  await src.stop();
  dest = await MongoMemoryServer.create();
  await tool('mongorestore', ['--uri=' + dest.getUri(), '--archive=' + archive, '--gzip', '--stopOnError']);
  await mongoose.connect(dest.getUri(db), { autoIndex: false, autoCreate: false });
  assert.deepEqual(await snapshot(), before);
  console.log('Restore verified: documents and indexes for ' + Object.keys(before).join(', '));
} finally {
  await mongoose.disconnect();
  await Promise.all([src?.stop(), dest?.stop()]);
  await rm(archive, { force: true });
  await import('node:fs/promises').then(fs => fs.rmdir(dir));
}
