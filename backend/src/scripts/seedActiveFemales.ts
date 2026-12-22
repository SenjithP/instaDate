import { logger, summarizeErrorForLog } from '../config/logger.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { DiscoverySessionModel } from '../modules/discovery/discoverySession.model.js';
import { EmergencyContactModel } from '../modules/emergencyContact/emergencyContact.model.js';
import { UserLiveLocationModel } from '../modules/radar/radar.model.js';
import { encodeGeohash } from '../modules/radar/radar.service.js';
import { UserModel } from '../modules/users/user.model.js';
import { assertSafeSeedDatabaseTarget } from './seedGuard.js';

const ACTIVE_FEMALES = [
  { name: 'Riya Kapoor', occupation: 'UX Designer', vibe: 'Coffee now', distMeters: 240, angleDeg: 15 },
  { name: 'Ananya Verma', occupation: 'Product Manager', vibe: 'Walk', distMeters: 285, angleDeg: 55 },
  { name: 'Meera Nair', occupation: 'Architect', vibe: 'Coffee now', distMeters: 310, angleDeg: 95 },
  { name: 'Diya Sharma', occupation: 'Software Engineer', vibe: 'Just chat', distMeters: 340, angleDeg: 135 },
  { name: 'Kiara Joshi', occupation: 'Brand Strategist', vibe: 'Quick bite', distMeters: 365, angleDeg: 175 },
  { name: 'Saanvi Iyer', occupation: 'Data Analyst', vibe: 'Coffee now', distMeters: 390, angleDeg: 215 },
  { name: 'Tara Kulkarni', occupation: 'Filmmaker', vibe: 'Walk', distMeters: 415, angleDeg: 255 },
  { name: 'Aditi Menon', occupation: 'Doctor', vibe: 'Coffee now', distMeters: 440, angleDeg: 290 },
  { name: 'Kavya Malhotra', occupation: 'Content Lead', vibe: 'Just chat', distMeters: 460, angleDeg: 325 },
  { name: 'Naina Bansal', occupation: 'Founder', vibe: 'Quick bite', distMeters: 480, angleDeg: 350 },
];

const LIFESTYLE_IMAGES = [
  'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80',
];

function offsetLatLng(
  centerLat: number,
  centerLng: number,
  distanceMeters: number,
  bearingDeg: number
): { lat: number; lng: number } {
  const rad = (bearingDeg * Math.PI) / 180;
  const dLat = (distanceMeters * Math.cos(rad)) / 111_320;
  const dLng =
    (distanceMeters * Math.sin(rad)) /
    (111_320 * Math.cos((centerLat * Math.PI) / 180));
  return {
    lat: Number((centerLat + dLat).toFixed(6)),
    lng: Number((centerLng + dLng).toFixed(6)),
  };
}

async function run() {
  assertSafeSeedDatabaseTarget('seedActiveFemales');
  await connectDatabase();

  const realUser = await UserModel.findOne({
    email: { $not: /^(?:seed\.|core-|prox-)|@(?:example|test)\.com$/i },
  })
    .sort({ updatedAt: -1 })
    .lean();

  let centerLat = 12.9716;
  let centerLng = 77.5946;

  if (realUser) {
    const live = await UserLiveLocationModel.findOne({
      userId: realUser._id.toString(),
    }).lean();
    if (live) {
      centerLat = live.fuzzedLat;
      centerLng = live.fuzzedLng;
    } else if (realUser.geoLocation?.coordinates?.length === 2) {
      centerLng = realUser.geoLocation.coordinates[0]!;
      centerLat = realUser.geoLocation.coordinates[1]!;
    }
  }

  console.log('Seeding 10 active female development profiles on Discovery/Radar');

  const now = new Date();
  const expiresAt = new Date(now.getTime() + 12 * 60 * 60 * 1000);

  for (let i = 0; i < ACTIVE_FEMALES.length; i++) {
    const profile = ACTIVE_FEMALES[i]!;
    const email = `seed.active.female.${String(i + 1).padStart(2, '0')}@instadate.dev`;
    const { lat, lng } = offsetLatLng(
      centerLat,
      centerLng,
      profile.distMeters,
      profile.angleDeg
    );

    const portraitNum = 10 + i * 3;
    const primaryUrl = `https://randomuser.me/api/portraits/women/${portraitNum}.jpg`;
    const secondaryUrl = `https://randomuser.me/api/portraits/women/${portraitNum + 1}.jpg`;
    const birthYear = 1995 + (i % 7);

    const userDoc = await UserModel.findOneAndUpdate(
      { email },
      {
        $set: {
          email,
          emailVerified: true,
          phoneVerified: true,
          displayName: profile.name,
          dateOfBirth: new Date(Date.UTC(birthYear, i % 12, 10 + i)),
          gender: 'Women',
          showGenderOnProfile: true,
          interestedIn: 'Everyone',
          isProfileComplete: true,
          onboardingStep: 'ONBOARDING_COMPLETED',
          isOnboardingComplete: true,
          onboardingCompletedAt: now,
          isPhotoVerified: true,
          photoVerifiedAt: now,
          permissions: { location: true, notifications: true, camera: true },
          geoLocation: { type: 'Point', coordinates: [lng, lat] },
          freeNowUntil: expiresAt,
          isPaused: false,
          isActive: true,
          avatarUrl: primaryUrl,
          providers: ['email'],
          media: [
            {
              slotIndex: 0,
              publicId: `seed-active-f/${i + 1}/slot-0`,
              url: primaryUrl,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 180000,
            },
            {
              slotIndex: 1,
              publicId: `seed-active-f/${i + 1}/slot-1`,
              url: secondaryUrl,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 180000,
            },
            {
              slotIndex: 2,
              publicId: `seed-active-f/${i + 1}/slot-2`,
              url: LIFESTYLE_IMAGES[i % LIFESTYLE_IMAGES.length]!,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 210000,
            },
            {
              slotIndex: 3,
              publicId: `seed-active-f/${i + 1}/slot-3`,
              url: LIFESTYLE_IMAGES[(i + 2) % LIFESTYLE_IMAGES.length]!,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 210000,
            },
          ],
          prompts: {
            about_me: {
              relationshipGoal: 'Long-term partner',
              drinking: 'Socially',
              smoking: 'Non-smoker',
              workout: 'Often',
              pets: i % 2 === 0 ? 'Dog' : 'Cat',
              occupation: profile.occupation,
              livesIn: 'Nearby',
              languages: ['English', 'Hindi'],
            },
            date_vibes: {
              idealFirstDate: 'Coffee',
              bestTimeOfDay: 'Evening',
              budgetVibe: 'Chill',
              travelDistance: 'Under 2 km',
              whoPays: 'Split it',
              meetingPlace: 'Public place',
              readyWithin: '30 min',
              perfectFirstDate: 'Specialty coffee and an easy walk nearby.',
              goToDateSpot: 'Neighborhood café',
              winMeOver: 'Good energy and showing up on time.',
            },
            lets_chat_about: {
              topics: ['Travel', 'Food', 'Music'],
              chatPreference: 'Deep talks',
              replySpeed: 'Right away',
              humor: 'Wholesome',
              askMeAbout: 'Best coffee spots nearby',
              debateMeOn: 'Cold brew vs iced latte',
              talkForHoursAbout: 'Travel stories and startups',
            },
          },
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const userId = userDoc._id.toString();

    await EmergencyContactModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          userId,
          name: 'Trusted Friend',
          phone: '+919800000000',
          relation: 'Friend',
          consentConfirmed: true,
          confirmedAt: now,
        },
      },
      { upsert: true }
    );

    await DiscoverySessionModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          userId,
          vibe: profile.vibe,
          verifiedOnly: false,
          womenFirstOnly: false,
          isActive: true,
          startedAt: now,
          expiresAt,
        },
      },
      { upsert: true }
    );

    await UserLiveLocationModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          userId,
          fuzzedLat: lat,
          fuzzedLng: lng,
          exactLat: lat,
          exactLng: lng,
          geohash: encodeGeohash(lat, lng),
          updatedAt: now,
        },
      },
      { upsert: true }
    );
  }

  console.log('Seeded 10 active female profiles with Discovery ON and live Radar coordinates.');
  await disconnectDatabase();
}

void run().catch(async (err) => {
  logger.error(summarizeErrorForLog(err), 'Development seed failed');
  await disconnectDatabase();
  process.exit(1);
});
