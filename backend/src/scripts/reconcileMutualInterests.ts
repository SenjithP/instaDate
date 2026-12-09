import { connectDatabase, disconnectDatabase } from '../config/database.js';
import { InterestModel } from '../modules/interests/interest.model.js';
import { interestsService } from '../modules/interests/interests.service.js';

async function run() {
  await connectDatabase();
  const pending = await InterestModel.find({ status: 'PENDING' }).lean();
  let matchedCount = 0;

  for (const a of pending) {
    const reverse = await InterestModel.findOne({
      fromUserId: a.toUserId,
      toUserId: a.fromUserId,
      status: 'PENDING',
    }).lean();

    if (reverse) {
      const res = await interestsService.respondToInterest(
        a._id.toString(),
        a.toUserId,
        { action: 'ACCEPT' }
      );
      await InterestModel.updateOne(
        { _id: reverse._id },
        { $set: { status: 'ACCEPTED', respondedAt: new Date() } }
      );
      matchedCount++;
      console.log(
        `Matched mutual pending interests ${a._id} & ${reverse._id} -> Match ${res.match?.id}`
      );
    }
  }

  console.log(`Reconciled ${matchedCount} mutual pending interest pair(s).`);
  await disconnectDatabase();
}

void run().catch(async (err) => {
  console.error(err);
  await disconnectDatabase();
  process.exit(1);
});
