import { randomUUID } from 'node:crypto';
import { isDatabaseEnabled } from '../../config/database.js';
import { MessageModel } from './message.model.js';

export interface MessageRecord {
  id: string;
  matchId: string;
  senderId: string;
  text: string;
  clientMessageId?: string;
  readBy: string[];
  safetyWarning: boolean;
  safetyReason?: string;
  hidden?: boolean;
  canvasArtwork?: {
    sessionId: string;
    topStrokes: Array<{
      id: string;
      color: string;
      width: number;
      points: Array<{ x: number; y: number }>;
    }>;
    bottomStrokes: Array<{
      id: string;
      color: string;
      width: number;
      points: Array<{ x: number; y: number }>;
    }>;
  } | null | undefined;
  createdAt: Date;
}

const mockMessages = new Map<string, MessageRecord[]>();

export const chatRepository = {
  async findByClientMessageId(
    matchId: string,
    senderId: string,
    clientMessageId: string
  ): Promise<MessageRecord | null> {
    if (!clientMessageId) return null;
    if (!isDatabaseEnabled()) {
      const existing = mockMessages.get(matchId) ?? [];
      return (
        existing.find(
          (m) => m.senderId === senderId && m.clientMessageId === clientMessageId
        ) ?? null
      );
    }
    const doc = await MessageModel.findOne({
      matchId,
      senderId,
      clientMessageId,
    }).lean();
    if (!doc) return null;
    return {
      id: doc._id.toString(),
      matchId: doc.matchId,
      senderId: doc.senderId,
      text: doc.text,
      ...(doc.clientMessageId ? { clientMessageId: doc.clientMessageId } : {}),
      readBy: doc.readBy,
      safetyWarning: Boolean(doc.safetyWarning),
      ...(doc.safetyReason ? { safetyReason: doc.safetyReason } : {}),
      ...(doc.canvasArtwork ? { canvasArtwork: doc.canvasArtwork as MessageRecord['canvasArtwork'] } : {}),
      createdAt: doc.createdAt,
    };
  },

  async createMessage(input: {
    matchId: string;
    senderId: string;
    text: string;
    clientMessageId?: string;
    safetyWarning?: boolean;
    safetyReason?: string;
    hidden?: boolean;
    canvasArtwork?: MessageRecord['canvasArtwork'];
  }): Promise<{ message: MessageRecord; created: boolean }> {
    if (!isDatabaseEnabled()) {
      if (input.clientMessageId) {
        const dup = await this.findByClientMessageId(
          input.matchId,
          input.senderId,
          input.clientMessageId
        );
        if (dup) {
          return { message: dup, created: false };
        }
      }
      const record: MessageRecord = {
        id: randomUUID(),
        matchId: input.matchId,
        senderId: input.senderId,
        text: input.text,
        ...(input.clientMessageId ? { clientMessageId: input.clientMessageId } : {}),
        readBy: [input.senderId],
        safetyWarning: Boolean(input.safetyWarning),
        ...(input.safetyReason ? { safetyReason: input.safetyReason } : {}),
        ...(input.hidden ? { hidden: true } : {}),
        ...(input.canvasArtwork ? { canvasArtwork: input.canvasArtwork } : {}),
        createdAt: new Date(),
      };
      const existing = mockMessages.get(input.matchId) ?? [];
      mockMessages.set(input.matchId, [...existing, record]);
      return { message: record, created: true };
    }

    try {
      const created = await MessageModel.create({
        matchId: input.matchId,
        senderId: input.senderId,
        text: input.text,
        ...(input.clientMessageId ? { clientMessageId: input.clientMessageId } : {}),
        readBy: [input.senderId],
        safetyWarning: Boolean(input.safetyWarning),
        ...(input.safetyReason ? { safetyReason: input.safetyReason } : {}),
        hidden: Boolean(input.hidden),
        ...(input.canvasArtwork ? { canvasArtwork: input.canvasArtwork } : {}),
      });
      return {
        message: {
          id: created._id.toString(),
          matchId: created.matchId,
          senderId: created.senderId,
          text: created.text,
          ...(created.clientMessageId ? { clientMessageId: created.clientMessageId } : {}),
          readBy: created.readBy,
          safetyWarning: Boolean(created.safetyWarning),
          ...(created.safetyReason ? { safetyReason: created.safetyReason } : {}),
          ...(created.hidden ? { hidden: true } : {}),
          ...(created.canvasArtwork
            ? { canvasArtwork: created.canvasArtwork as MessageRecord['canvasArtwork'] }
            : {}),
          createdAt: created.createdAt,
        },
        created: true,
      };
    } catch (err: unknown) {
      const mongoCode = (err as { code?: number })?.code;
      if (mongoCode === 11000 && input.clientMessageId) {
        const existing = await this.findByClientMessageId(
          input.matchId,
          input.senderId,
          input.clientMessageId
        );
        if (existing) {
          return { message: existing, created: false };
        }
      }
      throw err;
    }
  },

  async listMessages(
    matchId: string,
    options: { cursor?: string; limit: number }
  ): Promise<{ messages: MessageRecord[]; nextCursor: string | null }> {
    if (!isDatabaseEnabled()) {
      const all = [...(mockMessages.get(matchId) ?? [])]
        .filter((m) => !m.hidden)
        .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
      const filtered = options.cursor
        ? all.filter((m) => m.createdAt.toISOString() < options.cursor!)
        : all;
      const slice = filtered.slice(0, options.limit);
      const nextCursor =
        filtered.length > options.limit
          ? slice[slice.length - 1]!.createdAt.toISOString()
          : null;
      return { messages: slice.reverse(), nextCursor };
    }

    const query: Record<string, unknown> = { matchId };
    if (options.cursor) {
      query.createdAt = { $lt: new Date(options.cursor) };
    }

    const docs = await MessageModel.find({ ...query, hidden: { $ne: true } })
      .sort({ createdAt: -1 })
      .limit(options.limit + 1)
      .lean();

    const hasMore = docs.length > options.limit;
    const pageDocs = hasMore ? docs.slice(0, options.limit) : docs;
    const mapped = pageDocs.map((d) => ({
      id: d._id.toString(),
      matchId: d.matchId,
      senderId: d.senderId,
      text: d.text,
      readBy: d.readBy,
      safetyWarning: Boolean(d.safetyWarning),
      ...(d.safetyReason ? { safetyReason: d.safetyReason } : {}),
      ...(d.canvasArtwork ? { canvasArtwork: d.canvasArtwork as MessageRecord['canvasArtwork'] } : {}),
      createdAt: d.createdAt,
    }));

    const nextCursor = hasMore
      ? mapped[mapped.length - 1]!.createdAt.toISOString()
      : null;
    return { messages: mapped.reverse(), nextCursor };
  },

  async getLastMessageAndUnreadCount(
    matchId: string,
    userId: string
  ): Promise<{ lastMessage: MessageRecord | null; unreadCount: number }> {
    if (!isDatabaseEnabled()) {
      const msgs = (mockMessages.get(matchId) ?? []).filter((m) => !m.hidden);
      const last = msgs.length > 0 ? msgs[msgs.length - 1]! : null;
      const unreadCount = msgs.filter(
        (m) => m.senderId !== userId && !m.readBy.includes(userId)
      ).length;
      return { lastMessage: last, unreadCount };
    }

    const [lastDoc, unreadCount] = await Promise.all([
      MessageModel.findOne({ matchId, hidden: { $ne: true } }).sort({ createdAt: -1 }).lean(),
      MessageModel.countDocuments({
        matchId,
        hidden: { $ne: true },
        senderId: { $ne: userId },
        readBy: { $ne: userId },
      }),
    ]);

    return {
      lastMessage: lastDoc
        ? {
            id: lastDoc._id.toString(),
            matchId: lastDoc.matchId,
            senderId: lastDoc.senderId,
            text: lastDoc.text,
            readBy: lastDoc.readBy,
            safetyWarning: Boolean(lastDoc.safetyWarning),
            ...(lastDoc.safetyReason
              ? { safetyReason: lastDoc.safetyReason }
              : {}),
            ...(lastDoc.canvasArtwork
              ? { canvasArtwork: lastDoc.canvasArtwork as MessageRecord['canvasArtwork'] }
              : {}),
            createdAt: lastDoc.createdAt,
          }
        : null,
      unreadCount,
    };
  },

  async markMatchRead(matchId: string, userId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      const msgs = (mockMessages.get(matchId) ?? []).filter((m) => !m.hidden);
      mockMessages.set(
        matchId,
        msgs.map((m) =>
          m.readBy.includes(userId) ? m : { ...m, readBy: [...m.readBy, userId] }
        )
      );
      return;
    }

    await MessageModel.updateMany(
      { matchId, readBy: { $ne: userId } },
      { $addToSet: { readBy: userId } }
    );
  },

  // Publication and cancellation compete for the same hidden message.
  async cancelHiddenArtwork(messageId: string): Promise<boolean> {
    if (!isDatabaseEnabled()) {
      for (const [matchId, msgs] of mockMessages) {
        const target = msgs.find(m => m.id === messageId);
        if (!target) continue;
        if (!target.hidden) return false;
        mockMessages.set(matchId, msgs.filter(m => m.id !== messageId));
        return true;
      }
      return true;
    }
    const removed = await MessageModel.deleteOne({ _id: messageId, hidden: true });
    // A report can be retried if the session write failed after deletion.
    return removed.deletedCount === 1 || !(await MessageModel.exists({ _id: messageId }));
  },

  async publishMessageById(messageId: string): Promise<void> {
    if (!isDatabaseEnabled()) {
      for (const msgs of mockMessages.values()) {
        const target = msgs.find(m => m.id === messageId);
        if (target) {
          target.hidden = false;
          return;
        }
      }
    } else {
      const result = await MessageModel.updateOne({ _id: messageId }, { $set: { hidden: false } });
      if (result.matchedCount === 1) return;
    }
    throw new Error('Artwork no longer available');
  },

  async deleteMessageById(messageId: string): Promise<void> {
    if (!messageId) return;
    if (!isDatabaseEnabled()) {
      for (const [matchId, msgs] of mockMessages.entries()) {
        const filtered = msgs.filter((m) => m.id !== messageId);
        if (filtered.length !== msgs.length) {
          mockMessages.set(matchId, filtered);
        }
      }
      return;
    }
    await MessageModel.deleteOne({ _id: messageId });
  },
};
