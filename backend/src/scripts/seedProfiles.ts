import { logger, summarizeErrorForLog } from '../config/logger.js';
import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { DiscoverySessionModel } from '../modules/discovery/discoverySession.model.js';
import { EmergencyContactModel } from '../modules/emergencyContact/emergencyContact.model.js';
import { UserLiveLocationModel } from '../modules/radar/radar.model.js';
import { encodeGeohash } from '../modules/radar/radar.service.js';
import { UserModel } from '../modules/users/user.model.js';
import { assertSafeSeedDatabaseTarget } from './seedGuard.js';

const MALE_NAMES = [
  'Aarav Sharma', 'Vivaan Verma', 'Aditya Nair', 'Vihaan Kapoor', 'Arjun Mehta',
  'Sai Iyer', 'Reyansh Joshi', 'Ayaan Khan', 'Krishna Rao', 'Ishaan Malhotra',
  'Shaurya Gupta', 'Atharv Kulkarni', 'Kabir Bansal', 'Rohan Deshmukh', 'Karan Gill',
  'Siddharth Menon', 'Rahul Chatterjee', 'Vikram Sethi', 'Nikhil Agarwal', 'Pranav Hegde',
  'Devansh Tiwari', 'Harshvardhan Roy', 'Tanmay Joshi', 'Yashwardhan Dubey', 'Anirudh Pillai',
  'Rishabh Saxena', 'Manav Chawla', 'Kunal Khanna', 'Dhruv Bhatia', 'Varun Krishnan',
  'Abhishek Pandey', 'Nitin Choudhary', 'Gaurav Mishra', 'Samarth Reddy', 'Utkarsh Sinha',
  'Rajat Malhotra', 'Tarun Bedi', 'Saurabh Patwardhan', 'Mayank Jain', 'Tushar Ahuja',
  'Akshay Nambiar', 'Chirag Parekh', 'Deepak Sood', 'Kartikeya Bose', 'Lakshya Grover',
  'Mihir Gokhale', 'Omkar Sawant', 'Parthiv Shah', 'Shubham Bhardwaj', 'Zain Siddiqui',
];

const FEMALE_NAMES = [
  'Aanya Sharma', 'Diya Nair', 'Ananya Kapoor', 'Ira Mehta', 'Myra Verma',
  'Saanvi Iyer', 'Kiara Joshi', 'Riya Malhotra', 'Meera Rao', 'Tara Kulkarni',
  'Aditi Deshmukh', 'Kavya Menon', 'Naina Bansal', 'Shreya Chatterjee', 'Pooja Sethi',
  'Neha Agarwal', 'Rhea Hegde', 'Tanvi Tiwari', 'Ishita Roy', 'Nandini Pillai',
  'Simran Gill', 'kritika Saxena', 'Mansi Chawla', 'Pallavi Khanna', 'Avni Bhatia',
  'Sneha Krishnan', 'Priya Pandey', 'Sakshi Choudhary', 'Aishwarya Mishra', 'Divya Reddy',
  'Esha Sinha', 'Gauri Patwardhan', 'Harshita Jain', 'Jhanvi Ahuja', 'Komal Nambiar',
  'Lavanya Parekh', 'Mahima Sood', 'Nikita Bose', 'Ojasvi Grover', 'Prachi Gokhale',
  'Radhika Sawant', 'Sanika Shah', 'Trisha Bhardwaj', 'Urvi Siddiqui', 'Vaishnavi Gupta',
  'Zoya Khan', 'Alisha Dsouza', 'Bhavna Joshi', 'Charvi Dubey', 'Devika Anand',
];

const OCCUPATIONS = [
  'Product Designer', 'Software Engineer', 'Architect', 'Marketing Lead',
  'Data Scientist', 'UX Researcher', 'Filmmaker', 'Financial Analyst',
  'Doctor', 'Founder', 'Chef & Baker', 'Content Strategist',
];

const INSIDE_500KM_CITIES = [
  { name: 'Bengaluru', latOffset: 0.0025, lngOffset: 0.0012 }, // ~300m
  { name: 'Bengaluru', latOffset: -0.0022, lngOffset: 0.0018 }, // ~315m
  { name: 'Bengaluru', latOffset: 0.0016, lngOffset: -0.0026 }, // ~330m
  { name: 'Bengaluru', latOffset: -0.0031, lngOffset: -0.0011 }, // ~365m
  { name: 'Bengaluru', latOffset: 0.045, lngOffset: 0.03 }, // ~6 km
  { name: 'Whitefield', latOffset: 0.01, lngOffset: 0.14 }, // ~15 km
  { name: 'Electronic City', latOffset: -0.12, lngOffset: 0.07 }, // ~15 km
  { name: 'Mysuru', latOffset: -0.67, lngOffset: -0.95 }, // ~128 km
  { name: 'Tumakuru', latOffset: 0.37, lngOffset: -0.49 }, // ~67 km
  { name: 'Hosur', latOffset: -0.23, lngOffset: 0.23 }, // ~35 km
  { name: 'Coimbatore', latOffset: -1.95, lngOffset: -0.63 }, // ~228 km
  { name: 'Chennai', latOffset: 0.11, lngOffset: 2.67 }, // ~290 km
  { name: 'Mangaluru', latOffset: -0.06, lngOffset: -2.74 }, // ~297 km
  { name: 'Kochi', latOffset: -3.03, lngOffset: -1.32 }, // ~365 km
];

const OUTSIDE_500KM_CITIES = [
  { name: 'Mumbai', lat: 19.076, lng: 72.8777 },
  { name: 'New Delhi', lat: 28.6139, lng: 77.209 },
  { name: 'Pune', lat: 18.5204, lng: 73.8567 },
  { name: 'Jaipur', lat: 26.9124, lng: 75.7873 },
  { name: 'Kolkata', lat: 22.5726, lng: 88.3639 },
  { name: 'Ahmedabad', lat: 23.0225, lng: 72.5714 },
  { name: 'Chandigarh', lat: 30.7333, lng: 76.7794 },
  { name: 'Hyderabad', lat: 17.385, lng: 78.4867 },
  { name: 'Kochi North', lat: 9.9312, lng: 76.2673 },
  { name: 'Indore', lat: 22.7196, lng: 75.8577 },
];

const VIBES = ['Coffee now', 'Walk', 'Just chat', 'Quick bite'] as const;
const FIRST_DATES = ['Coffee', 'Walk', 'Dinner', 'Live music', 'Games night'] as const;
const TOPIC_SETS = [
  ['Travel', 'Food', 'Music'],
  ['Movies', 'Startups', 'Tech'],
  ['Fitness', 'Books', 'Art'],
  ['Music', 'Cricket', 'Travel'],
] as const;

const LIFESTYLE_IMAGES = [
  'https://images.unsplash.com/photo-1511920170033-f8396924c348?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1501339847302-ac426a4a7cbb?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1495474472287-4d71bcdd2085?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1507525428034-b723cf961d3e?auto=format&fit=crop&w=800&q=80',
  'https://images.unsplash.com/photo-1476514525535-07fb3b4ae5f1?auto=format&fit=crop&w=800&q=80',
];

function capitalizeName(name: string): string {
  return name.charAt(0).toUpperCase() + name.slice(1);
}

async function runSeed() {
  assertSafeSeedDatabaseTarget('seedProfiles');
  await connectDatabase();

  // Detect existing real user's coordinates so "inside 500km" & radar align with the active tester
  const realUser = await UserModel.findOne({
    email: { $not: /^seed\.profile\./ },
    'geoLocation.coordinates.0': { $exists: true },
  })
    .sort({ updatedAt: -1 })
    .lean();

  const centerLng = realUser?.geoLocation?.coordinates?.[0] ?? 77.5946;
  const centerLat = realUser?.geoLocation?.coordinates?.[1] ?? 12.9716;
  console.log('Seeding 100 development profiles on Discovery/Radar');

  const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
  let seededCount = 0;

  for (let i = 0; i < 100; i++) {
    const isMale = i < 50;
    const genderIdx = isMale ? i : i - 50;
    const isInside500Km = genderIdx < 25;
    const isRadarRange = isInside500Km && genderIdx < 8;

    const rawName = isMale ? MALE_NAMES[genderIdx]! : FEMALE_NAMES[genderIdx]!;
    const displayName = capitalizeName(rawName);
    const email = `seed.profile.${String(i + 1).padStart(3, '0')}@instadate.dev`;

    let lat: number;
    let lng: number;
    let city: string;

    if (isInside500Km) {
      const spot =
        isRadarRange
          ? INSIDE_500KM_CITIES[genderIdx % 4]!
          : INSIDE_500KM_CITIES[4 + (genderIdx % (INSIDE_500KM_CITIES.length - 4))]!;
      // Add tiny jitter so profiles don't stack on identical coordinates
      const jitterLat = ((genderIdx * 7) % 11 - 5) * 0.00012;
      const jitterLng = ((genderIdx * 13) % 11 - 5) * 0.00012;
      lat = Number((centerLat + spot.latOffset + jitterLat).toFixed(6));
      lng = Number((centerLng + spot.lngOffset + jitterLng).toFixed(6));
      city = spot.name;
    } else {
      const farSpot =
        OUTSIDE_500KM_CITIES[(genderIdx - 25) % OUTSIDE_500KM_CITIES.length]!;
      lat = Number((farSpot.lat + ((genderIdx % 5) - 2) * 0.02).toFixed(6));
      lng = Number((farSpot.lng + ((genderIdx % 7) - 3) * 0.02).toFixed(6));
      city = farSpot.name;
    }

    const portraitNum = 1 + ((genderIdx * 2 + (isMale ? 1 : 2)) % 95);
    const portraitFolder = isMale ? 'men' : 'women';
    const primaryUrl = `https://randomuser.me/api/portraits/${portraitFolder}/${portraitNum}.jpg`;
    const secondaryUrl = `https://randomuser.me/api/portraits/${portraitFolder}/${((portraitNum + 17) % 95) + 1}.jpg`;
    const lifestyleA = LIFESTYLE_IMAGES[i % LIFESTYLE_IMAGES.length]!;
    const lifestyleB = LIFESTYLE_IMAGES[(i + 3) % LIFESTYLE_IMAGES.length]!;

    const birthYear = 1993 + (i % 10);
    const dateOfBirth = new Date(Date.UTC(birthYear, i % 12, 1 + (i % 27)));
    const occupation = OCCUPATIONS[i % OCCUPATIONS.length]!;
    const topics = TOPIC_SETS[i % TOPIC_SETS.length]!;
    const idealFirstDate = FIRST_DATES[i % FIRST_DATES.length]!;

    const userDoc = await UserModel.findOneAndUpdate(
      { email },
      {
        $set: {
          email,
          emailVerified: true,
          phoneVerified: true,
          displayName,
          dateOfBirth,
          gender: isMale ? 'Man' : 'Women',
          showGenderOnProfile: true,
          interestedIn: isMale ? 'Women' : 'Men',
          isProfileComplete: true,
          onboardingStep: 'ONBOARDING_COMPLETED',
          isOnboardingComplete: true,
          onboardingCompletedAt: new Date(),
          isPhotoVerified: true,
          photoVerifiedAt: new Date(),
          permissions: { location: true, notifications: true, camera: true },
          geoLocation: { type: 'Point', coordinates: [lng, lat] },
          freeNowUntil: isInside500Km ? expiresAt : undefined,
          isPaused: false,
          isActive: true,
          avatarUrl: primaryUrl,
          providers: ['email'],
          media: [
            {
              slotIndex: 0,
              publicId: `seed/${i + 1}/slot-0`,
              url: primaryUrl,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 180000,
            },
            {
              slotIndex: 1,
              publicId: `seed/${i + 1}/slot-1`,
              url: secondaryUrl,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 180000,
            },
            {
              slotIndex: 2,
              publicId: `seed/${i + 1}/slot-2`,
              url: lifestyleA,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 220000,
            },
            {
              slotIndex: 3,
              publicId: `seed/${i + 1}/slot-3`,
              url: lifestyleB,
              type: 'image',
              mimeType: 'image/jpeg',
              sizeBytes: 220000,
            },
          ],
          prompts: {
            about_me: {
              relationshipGoal: 'Long-term partner',
              drinking: 'Socially',
              smoking: 'Non-smoker',
              workout: 'Often',
              pets: i % 2 === 0 ? 'Dog' : 'Cat',
              occupation,
              livesIn: city,
              languages: ['English', 'Hindi'],
            },
            date_vibes: {
              idealFirstDate,
              bestTimeOfDay: 'Evening',
              budgetVibe: 'Chill',
              travelDistance: 'Under 2 km',
              whoPays: 'Split it',
              meetingPlace: 'Public place',
              readyWithin: '30 min',
              perfectFirstDate: `Grabbing ${idealFirstDate.toLowerCase()} in ${city} and talking for hours.`,
              goToDateSpot: `Central High Street, ${city}`,
              winMeOver: 'Warm energy, curiosity, and good humor.',
            },
            lets_chat_about: {
              topics: [...topics],
              chatPreference: 'Deep talks',
              replySpeed: 'Within an hour',
              humor: 'Wholesome',
              askMeAbout: `My favorite spots in ${city}`,
              debateMeOn: 'Morning filter coffee vs evening chai',
              talkForHoursAbout: `${topics[0]} and hidden travel gems`,
            },
          },
        },
      },
      { upsert: true, returnDocument: 'after' }
    );

    const userId = userDoc._id.toString();

    if (isRadarRange) {
      await EmergencyContactModel.findOneAndUpdate(
        { userId },
        {
          $set: {
            userId,
            name: 'Trusted Contact',
            phone: '+919800000000',
            relation: 'Family',
            consentConfirmed: true,
            confirmedAt: new Date(),
          },
        },
        { upsert: true }
      );

      await DiscoverySessionModel.findOneAndUpdate(
        { userId, isActive: true },
        {
          $set: {
            userId,
            vibe: VIBES[genderIdx % VIBES.length],
            verifiedOnly: false,
            womenFirstOnly: false,
            isActive: true,
            startedAt: new Date(),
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
            updatedAt: new Date(),
          },
        },
        { upsert: true }
      );
    }

    seededCount++;
  }

  console.log(
    `Successfully seeded ${seededCount} completed profiles (50 Male, 50 Female; 25 each inside 500km, 25 each outside 500km; 16 live on 200-500m Radar).`
  );
  await disconnectDatabase();
}

void runSeed().catch(async (err) => {
  logger.error(summarizeErrorForLog(err), 'Development seed failed');
  await disconnectDatabase();
  process.exit(1);
});
