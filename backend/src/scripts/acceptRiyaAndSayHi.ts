import jwt from 'jsonwebtoken';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { env } from '../config/env.js';
import { authRepository } from '../modules/auth/auth.repository.js';
import { chatService } from '../modules/chat/chat.service.js';
import { InterestModel } from '../modules/interests/interest.model.js';
import { interestsService } from '../modules/interests/interests.service.js';
import { MatchModel } from '../modules/matches/match.model.js';
import { UserModel } from '../modules/users/user.model.js';

async function run() {
  await connectDatabase();

  const riya = await UserModel.findOne({
    email: 'seed.active.female.01@instadate.dev',
  }).lean();
  if (!riya) {
    throw new Error('Riya Kapoor not found in database');
  }
  const riyaId = riya._id.toString();

  const pendingInterest = await InterestModel.findOne({
    toUserId: riyaId,
    status: 'PENDING',
  })
    .sort({ createdAt: -1 })
    .lean();

  if (!pendingInterest) {
    throw new Error('No pending interest found for Riya Kapoor');
  }

  const interestId = pendingInterest._id.toString();
  const baseUrl = `http://127.0.0.1:${env.PORT}`;

  // Sign a real session token for Riya so we can trigger the running server's Socket.IO
  const session = await authRepository.createSession({
    userId: riyaId,
    tokenHash: `seed-riya-hash-${Date.now()}`,
    familyId: `seed-riya-family-${Date.now()}`,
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

  let matchId: string | null = null;
  let usedHttp = false;

  try {
    const acceptRes = await fetch(
      `${baseUrl}/api/v1/interest/${interestId}/respond`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ action: 'ACCEPT' }),
      }
    );

    if (acceptRes.ok) {
      const acceptJson = (await acceptRes.json()) as {
        data: { match: { id: string } };
      };
      matchId = acceptJson.data.match.id;
      usedHttp = true;

      const msgRes = await fetch(
        `${baseUrl}/api/v1/chats/${matchId}/messages`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            text: 'Hi! Saw you nearby on Radar — want to grab coffee?',
          }),
        }
      );
      if (!msgRes.ok) {
        const errBody = await msgRes.text();
        throw new Error(`Message HTTP failed: ${msgRes.status} ${errBody}`);
      }
    }
  } catch (err) {
    console.warn('HTTP server call failed, falling back to direct service:', err);
  }

  if (!usedHttp) {
    const res = await interestsService.respondToInterest(interestId, riyaId, {
      action: 'ACCEPT',
    });
    matchId = res.match?.id ?? null;
    if (!matchId) {
      const m = await MatchModel.findOne({ users: riyaId })
        .sort({ createdAt: -1 })
        .lean();
      matchId = m?._id.toString() ?? null;
    }
    if (matchId) {
      await chatService.sendMessage(
        riyaId,
        matchId,
        'Hi! Saw you nearby on Radar — want to grab coffee?'
      );
    }
  }

  console.log(
    `Riya Kapoor accepted interest ${interestId} -> Match ${matchId} and sent "Hi!" (${usedHttp ? 'via live HTTP+Socket.IO server' : 'direct DB'}).`
  );
  await disconnectDatabase();
}

void run().catch(async (err) => {
  console.error('Failed:', err);
  await disconnectDatabase();
  process.exit(1);
});
