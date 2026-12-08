import jwt from 'jsonwebtoken';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { MatchModel } from '../modules/matches/match.model.js';
import { UserLiveLocationModel } from '../modules/radar/radar.model.js';
import { UserModel } from '../modules/users/user.model.js';

async function run() {
  await connectDatabase();

  const riya = await UserModel.findOne({
    email: 'seed.active.female.01@instadate.dev',
  }).lean();
  if (!riya) throw new Error('Riya Kapoor not found');
  const riyaId = riya._id.toString();

  const match = await MatchModel.findOne({
    users: riyaId,
    status: { $nin: ['EXPIRED', 'UNMATCHED'] },
  })
    .sort({ createdAt: -1 })
    .lean();
  if (!match) throw new Error('No active match found for Riya Kapoor');
  const matchId = match._id.toString();

  // Keep Riya's live radar location timestamp fresh
  await UserLiveLocationModel.updateOne(
    { userId: riyaId },
    { $set: { updatedAt: new Date() } }
  );

  const session = await authRepository.createSession({
    userId: riyaId,
    tokenHash: `seed-riya-loc-hash-${Date.now()}`,
    familyId: `seed-riya-loc-family-${Date.now()}`,
    expiresAt: new Date(Date.now() + 60 * 60 * 1000),
  });
  const token = jwt.sign(
    {
      sub: riyaId,
      sid: session.id,
      providers: ['email'],
      type: 'access',
    },
    env.JWT_ACCESS_SECRET,
    { expiresIn: '15m' }
  );

  const res = await fetch(
    `http://127.0.0.1:${env.PORT}/api/v1/matches/${matchId}/location-consent`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ enabled: true }),
    }
  );
  const body = await res.json();
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}: ${JSON.stringify(body)}`);
  }

  console.log(
    `Riya Kapoor enabled location consent on match ${matchId}:`,
    JSON.stringify(body)
  );
  await disconnectDatabase();
}

void run().catch(async (err) => {
  console.error('Failed:', err);
  await disconnectDatabase();
  process.exit(1);
});
