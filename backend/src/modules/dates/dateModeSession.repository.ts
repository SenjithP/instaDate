import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { DateModeSessionModel, type DateModeSessionDocument } from './dateModeSession.model.js';

export type DateModeSessionStatus = 'ACTIVE' | 'ENDED';
export type CheckInStatus = 'PENDING' | 'ALL_GOOD' | 'NEED_HELP' | 'UNANSWERED';

export interface CheckInEntry {
  userId: string;
  cycleNumber: number;
  dueAt: Date;
  status: CheckInStatus;
  respondedAt?: Date;
}

export interface ReachedHomeEntry {
  userId: string;
  reachedHomeSafely: boolean;
  updatedAt: Date;
}

export interface DateModeSessionRecord {
  id: string;
  datePlanId: string;
  matchId: string;
  users: [string, string];
  startedByUserId: string;
  startedAt: Date;
  status: DateModeSessionStatus;
  currentCycleNumber: number;
  checkIns: CheckInEntry[];
  endedByUserId?: string;
  endedAt?: Date;
  reachedHome: ReachedHomeEntry[];
  legacySource?: string;
  legacySourceId?: string;
  createdAt: Date;
  updatedAt: Date;
}

const mockDateModeSessions = new Map<string, DateModeSessionRecord>();

function mapDoc(doc: DateModeSessionDocument | any): DateModeSessionRecord {
  return {
    id: doc._id.toString(),
    datePlanId: doc.datePlanId,
    matchId: doc.matchId,
    users: [doc.users[0]!, doc.users[1]!],
    startedByUserId: doc.startedByUserId,
    startedAt: doc.startedAt,
    status: doc.status,
    currentCycleNumber: doc.currentCycleNumber ?? 1,
    checkIns: doc.checkIns.map((c: any) => ({
      userId: c.userId,
      cycleNumber: c.cycleNumber ?? 1,
      dueAt: c.dueAt,
      status: c.status,
      ...(c.respondedAt ? { respondedAt: c.respondedAt } : {}),
    })),
    ...(doc.endedByUserId ? { endedByUserId: doc.endedByUserId } : {}),
    ...(doc.endedAt ? { endedAt: doc.endedAt } : {}),
    reachedHome: doc.reachedHome.map((r: any) => ({
      userId: r.userId,
      reachedHomeSafely: r.reachedHomeSafely,
      updatedAt: r.updateAt || r.updatedAt,
    })),
    ...(doc.legacySource ? { legacySource: doc.legacySource } : {}),
    ...(doc.legacySourceId ? { legacySourceId: doc.legacySourceId } : {}),
    createdAt: doc.createdAt,
    updatedAt: doc.updatedAt,
  };
}

export const dateModeSessionRepository = {
  async createSession(input: {
    datePlanId: string;
    matchId: string;
    users: [string, string];
    startedByUserId: string;
  }): Promise<DateModeSessionRecord> {
    const now = new Date();
    const initialCheckIns: CheckInEntry[] = input.users.map((userId) => ({
      userId,
      cycleNumber: 1,
      dueAt: new Date(now.getTime() + 20 * 60 * 1000),
      status: 'PENDING',
    }));

    if (!isDatabaseEnabled()) {
      for (const s of mockDateModeSessions.values()) {
        if (s.datePlanId === input.datePlanId) {
          return s;
        }
      }
      const record: DateModeSessionRecord = {
        id: randomUUID(),
        ...input,
        status: 'ACTIVE',
        currentCycleNumber: 1,
        startedAt: now,
        checkIns: initialCheckIns,
        reachedHome: [],
        createdAt: now,
        updatedAt: now,
      };
      mockDateModeSessions.set(record.id, record);
      return record;
    }

    try {
      const created = await DateModeSessionModel.create({
        ...input,
        status: 'ACTIVE',
        currentCycleNumber: 1,
        checkIns: initialCheckIns,
        reachedHome: [],
      });
      return mapDoc(created);
    } catch (err: any) {
      if (err?.code === 11000) {
        const existing = await DateModeSessionModel.findOne({
          datePlanId: input.datePlanId,
        }).lean();
        if (existing) return mapDoc(existing);
      }
      throw err;
    }
  },

  async endActiveByMatchId(matchId: string, endedByUserId: string): Promise<void> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      for (const [id, s] of mockDateModeSessions.entries()) {
        if (s.matchId === matchId && s.status === 'ACTIVE') {
          mockDateModeSessions.set(id, {
            ...s,
            status: 'ENDED',
            endedByUserId,
            endedAt: now,
            updatedAt: now,
          });
        }
      }
      return;
    }
    await DateModeSessionModel.updateMany(
      { matchId, status: 'ACTIVE' },
      { $set: { status: 'ENDED', endedByUserId, endedAt: now } }
    );
  },

  async findById(sessionId: string): Promise<DateModeSessionRecord | null> {
    if (!isDatabaseEnabled()) {
      return mockDateModeSessions.get(sessionId) ?? null;
    }
    const doc = await DateModeSessionModel.findById(sessionId).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findByDatePlanId(datePlanId: string): Promise<DateModeSessionRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const s of mockDateModeSessions.values()) {
        if (s.datePlanId === datePlanId) {
          return s;
        }
      }
      return null;
    }
    const doc = await DateModeSessionModel.findOne({ datePlanId }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async findActiveByMatchId(matchId: string): Promise<DateModeSessionRecord | null> {
    if (!isDatabaseEnabled()) {
      for (const s of mockDateModeSessions.values()) {
        if (s.matchId === matchId && s.status === 'ACTIVE') {
          return s;
        }
      }
      return null;
    }
    const doc = await DateModeSessionModel.findOne({ matchId, status: 'ACTIVE' }).lean();
    return doc ? mapDoc(doc) : null;
  },

  async updateCheckIn(
    sessionId: string,
    userId: string,
    status: CheckInStatus,
    cycleNumber?: number
  ): Promise<DateModeSessionRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockDateModeSessions.get(sessionId);
      if (!existing || existing.status !== 'ACTIVE') return null;
      const targetCycle = cycleNumber ?? existing.currentCycleNumber ?? 1;
      const hasEntry = existing.checkIns.some(
        (c) => c.userId === userId && (c.cycleNumber ?? 1) === targetCycle
      );
      const updatedCheckIns = hasEntry
        ? existing.checkIns.map((c) => {
            if (c.userId !== userId || (c.cycleNumber ?? 1) !== targetCycle) return c;
            if (c.status === 'NEED_HELP' && status !== 'NEED_HELP') return c;
            return { ...c, status, respondedAt: now };
          })
        : [...existing.checkIns, { userId, cycleNumber: targetCycle, status, dueAt: now, respondedAt: now }];
      const updated: DateModeSessionRecord = {
        ...existing,
        currentCycleNumber: Math.max(existing.currentCycleNumber ?? 1, targetCycle),
        checkIns: updatedCheckIns,
        updatedAt: now,
      };
      mockDateModeSessions.set(sessionId, updated);
      return updated;
    }

    const existing = await DateModeSessionModel.findOne({ _id: sessionId, status: 'ACTIVE' }).lean();
    if (!existing) return null;
    const targetCycle = cycleNumber ?? (existing as any).currentCycleNumber ?? 1;
    const currentEntry = existing.checkIns.find(
      (c: any) => c.userId === userId && (c.cycleNumber ?? 1) === targetCycle
    );
    if (currentEntry?.status === 'NEED_HELP' && status !== 'NEED_HELP') {
      return mapDoc(existing);
    }

    if (!currentEntry) {
      const doc = await DateModeSessionModel.findOneAndUpdate(
        { _id: sessionId, status: 'ACTIVE' },
        {
          $push: { checkIns: { userId, cycleNumber: targetCycle, status, dueAt: now, respondedAt: now } },
          $max: { currentCycleNumber: targetCycle },
        },
        { new: true }
      ).lean();
      return doc ? mapDoc(doc) : null;
    }

    const doc = await DateModeSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'ACTIVE' },
      {
        $set: {
          'checkIns.$[elem].status': status,
          'checkIns.$[elem].respondedAt': now,
        },
        $max: { currentCycleNumber: targetCycle },
      },
      {
        arrayFilters: [{ 'elem.userId': userId, 'elem.cycleNumber': targetCycle }],
        new: true,
      }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async advanceCheckInCycle(
    sessionId: string,
    now: Date,
    nextDueAt: Date,
    expectedCycle: number
  ): Promise<DateModeSessionRecord | null> {
    if (!isDatabaseEnabled()) {
      const existing = mockDateModeSessions.get(sessionId);
      if (!existing || existing.status !== 'ACTIVE') return null;
      if ((existing.currentCycleNumber ?? 1) !== expectedCycle) return existing;

      const updatedOld = existing.checkIns.map((c) =>
        c.cycleNumber === expectedCycle && c.status === 'PENDING'
          ? { ...c, status: 'UNANSWERED' as CheckInStatus }
          : c
      );
      const nextEntries: CheckInEntry[] = existing.users.map((uid) => ({
        userId: uid,
        cycleNumber: expectedCycle + 1,
        dueAt: nextDueAt,
        status: 'PENDING',
      }));
      const updated: DateModeSessionRecord = {
        ...existing,
        currentCycleNumber: expectedCycle + 1,
        checkIns: [...updatedOld, ...nextEntries],
        updatedAt: now,
      };
      mockDateModeSessions.set(sessionId, updated);
      return updated;
    }

    // Mark PENDING entries in expectedCycle as UNANSWERED, then push fresh PENDING entries for expectedCycle + 1
    await DateModeSessionModel.updateOne(
      {
        _id: sessionId,
        status: 'ACTIVE',
        currentCycleNumber: expectedCycle,
      },
      {
        $set: { 'checkIns.$[elem].status': 'UNANSWERED' },
      },
      {
        arrayFilters: [
          {
            'elem.cycleNumber': expectedCycle,
            'elem.status': 'PENDING',
          },
        ],
      }
    );

    const existing = await DateModeSessionModel.findOne({
      _id: sessionId,
      status: 'ACTIVE',
      currentCycleNumber: expectedCycle,
    }).lean();
    if (!existing) return null;

    const nextEntries: CheckInEntry[] = existing.users.map((uid) => ({
      userId: uid,
      cycleNumber: expectedCycle + 1,
      dueAt: nextDueAt,
      status: 'PENDING',
    }));

    const doc = await DateModeSessionModel.findOneAndUpdate(
      { _id: sessionId, status: 'ACTIVE', currentCycleNumber: expectedCycle },
      {
        $set: { currentCycleNumber: expectedCycle + 1 },
        $push: { checkIns: { $each: nextEntries } },
      },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async markUnansweredCheckIns(now = new Date()): Promise<number> {
    let count = 0;
    if (!isDatabaseEnabled()) {
      for (const [id, session] of mockDateModeSessions.entries()) {
        if (session.status !== 'ACTIVE') continue;
        let modified = false;
        const updatedCheckIns = session.checkIns.map((c) => {
          if (c.status === 'PENDING' && c.dueAt <= now) {
            modified = true;
            count++;
            return { ...c, status: 'UNANSWERED' as CheckInStatus };
          }
          return c;
        });
        if (modified) {
          mockDateModeSessions.set(id, {
            ...session,
            checkIns: updatedCheckIns,
            updatedAt: now,
          });
        }
      }
      return count;
    }

    const result = await DateModeSessionModel.updateMany(
      {
        status: 'ACTIVE',
        'checkIns': { $elemMatch: { status: 'PENDING', dueAt: { $lte: now } } },
      },
      {
        $set: { 'checkIns.$[elem].status': 'UNANSWERED' },
      },
      { arrayFilters: [{ 'elem.status': 'PENDING', 'elem.dueAt': { $lte: now } }] }
    );
    return result.modifiedCount;
  },

  async endSession(
    sessionId: string,
    endedByUserId: string
  ): Promise<DateModeSessionRecord | null> {
    const now = new Date();
    if (!isDatabaseEnabled()) {
      const existing = mockDateModeSessions.get(sessionId);
      if (!existing) return null;
      const updated: DateModeSessionRecord = {
        ...existing,
        status: 'ENDED',
        endedByUserId,
        endedAt: now,
        updatedAt: now,
      };
      mockDateModeSessions.set(sessionId, updated);
      return updated;
    }

    const doc = await DateModeSessionModel.findByIdAndUpdate(
      sessionId,
      { $set: { status: 'ENDED', endedByUserId, endedAt: now } },
      { new: true }
    ).lean();
    return doc ? mapDoc(doc) : null;
  },

  async setReachedHome(
    sessionId: string,
    userId: string,
    reachedHomeSafely: boolean
  ): Promise<DateModeSessionRecord | null> {
    const now = new Date();
    const entry = { userId, reachedHomeSafely, updatedAt: now };

    if (!isDatabaseEnabled()) {
      const existing = mockDateModeSessions.get(sessionId);
      if (!existing) return null;
      const existingIndex = existing.reachedHome.findIndex((r) => r.userId === userId);
      const updatedReachedHome = existing.reachedHome.map((r, i) =>
        i === existingIndex ? entry : r
      );
      if (existingIndex === -1) {
        updatedReachedHome.push(entry);
      }
      const updated: DateModeSessionRecord = {
        ...existing,
        reachedHome: updatedReachedHome,
        updatedAt: now,
      };
      mockDateModeSessions.set(sessionId, updated);
      return updated;
    }

    const doc = await DateModeSessionModel.findOneAndUpdate(
      { _id: sessionId, 'reachedHome.userId': userId },
      {
        $set: { 'reachedHome.$.reachedHomeSafely': reachedHomeSafely, 'reachedHome.$.updatedAt': now },
      },
      { new: true }
    ).lean();
    if (doc) return mapDoc(doc);

    return DateModeSessionModel.findByIdAndUpdate(
      sessionId,
      { $push: { reachedHome: entry } },
      { new: true }
    )
      .lean()
      .then(mapDoc);
  },

  async findDueCheckins(now = new Date()): Promise<DateModeSessionRecord[]> {
    if (!isDatabaseEnabled()) {
      const due: DateModeSessionRecord[] = [];
      for (const s of mockDateModeSessions.values()) {
        if (
          s.status === 'ACTIVE' &&
          s.checkIns.some((c) => c.status === 'PENDING' && c.dueAt <= now)
        ) {
          due.push(s);
        }
      }
      return due;
    }

    const docs = await DateModeSessionModel.find({
      status: 'ACTIVE',
      'checkIns': { $elemMatch: { status: 'PENDING', dueAt: { $lte: now } } },
    }).lean();
    return docs.map(mapDoc);
  },
};