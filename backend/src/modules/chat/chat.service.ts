import { emitToMatch, emitToUser } from '../../realtime/socket.js';
import { shouldSendNotification } from '../../services/notificationPreferences.service.js';
import { sendExpoPushNotification } from '../../services/pushNotifications.js';
import { datePlanRepository } from '../dates/datePlan.repository.js';
import { matchesRepository } from '../matches/matches.repository.js';
import { ensureActiveMatch, matchesService } from '../matches/matches.service.js';
import { userRepository } from '../users/user.repository.js';
import { chatRepository } from './chat.repository.js';

const PHONE_REGEX = /(?:\+?\d[\s\-().]*){8,}/;
const URL_REGEX = /(?:https?:\/\/|www\.|\b[a-z0-9-]+\.(?:com|in|org|net|io|co|me|ly)\b)/i;
const MONEY_UPI_REGEX =
  /(?:\b(?:upi|gpay|paytm|phonepe|venmo|cashapp|send\s+money|transfer\s+\d+|rs\.?\s*\d+|inr\s*\d+)\b|\$\d+|@(?:okaxis|okicici|oksbi|okhdfcbank|ybl|ibl|paytm)\b)/i;

function detectChatSafetyRisk(text: string): {
  safetyWarning: boolean;
  safetyReason?: string;
} {
  if (PHONE_REGEX.test(text)) {
    return {
      safetyWarning: true,
      safetyReason:
        'Message may contain a phone number. Stay in-app until you meet safely.',
    };
  }
  if (URL_REGEX.test(text)) {
    return {
      safetyWarning: true,
      safetyReason:
        'Message contains an external link. Be cautious of off-platform links.',
    };
  }
  if (MONEY_UPI_REGEX.test(text)) {
    return {
      safetyWarning: true,
      safetyReason:
        'Message mentions money or payment handles. Never send money to someone you just matched with.',
    };
  }
  return { safetyWarning: false };
}

export const chatService = {
  async listChats(userId: string) {
    const { activeMatches, confirmedDates } =
      await matchesService.listMatches(userId);
    const allMatches = [...confirmedDates, ...activeMatches];

    const conversations = await Promise.all(
      allMatches.map(async (match) => {
        const { lastMessage, unreadCount } =
          await chatRepository.getLastMessageAndUnreadCount(match.id, userId);

        // Phase 9B: surface actual scheduled date info for planned dates
        let scheduledTime: string | undefined;
        let venueName: string | undefined;
        if (match.status === 'INVITE_SENT' || match.status === 'CONFIRMED') {
          const plan = await datePlanRepository.findActiveByMatchId(match.id);
          if (plan) {
            scheduledTime = plan.scheduledFor.toISOString();
            venueName = plan.venue?.name;
          }
        }

        return {
          matchId: match.id,
          status: match.status,
          remainingSeconds: match.remainingSeconds,
          peer: match.peer,
          unreadCount,
          lastMessage: lastMessage
            ? {
                id: lastMessage.id,
                senderId: lastMessage.senderId,
                text: lastMessage.text,
                createdAt: lastMessage.createdAt.toISOString(),
              }
            : null,
          ...(scheduledTime ? { scheduledTime } : {}),
          ...(venueName ? { venueName } : {}),
        };
      })
    );

    return { conversations };
  },

  async getMessages(
    userId: string,
    matchId: string,
    options: { cursor?: string; limit: number }
  ) {
    await ensureActiveMatch(matchId, userId);
    await chatRepository.markMatchRead(matchId, userId);
    emitToMatch(matchId, 'read_receipt', {
      matchId,
      userId,
      readAt: new Date().toISOString(),
    });
    const result = await chatRepository.listMessages(matchId, options);
    return {
      messages: result.messages.map((m) => ({
        id: m.id,
        matchId: m.matchId,
        senderId: m.senderId,
        text: m.text,
        readBy: m.readBy,
        safetyWarning: m.safetyWarning,
        ...(m.safetyReason ? { safetyReason: m.safetyReason } : {}),
        ...(m.canvasArtwork ? { canvasArtwork: m.canvasArtwork } : {}),
        createdAt: m.createdAt.toISOString(),
      })),
      nextCursor: result.nextCursor,
    };
  },

  async sendMessage(
    userId: string,
    matchId: string,
    text: string,
    clientMessageId?: string
  ) {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];

    if (clientMessageId) {
      const existing = await chatRepository.findByClientMessageId(
        matchId,
        userId,
        clientMessageId
      );
      if (existing) {
        const sender = await userRepository.findById(userId);
        return {
          id: existing.id,
          matchId: existing.matchId,
          senderId: existing.senderId,
          senderName: sender?.displayName ?? 'New message',
          text: existing.text,
          readBy: existing.readBy,
          safetyWarning: existing.safetyWarning,
          ...(existing.safetyReason ? { safetyReason: existing.safetyReason } : {}),
          createdAt: existing.createdAt.toISOString(),
        };
      }
    }

    const risk = detectChatSafetyRisk(text);

    const [{ message, created }, sender, peer] = await Promise.all([
      chatRepository.createMessage({
        matchId,
        senderId: userId,
        text,
        ...(clientMessageId ? { clientMessageId } : {}),
        safetyWarning: risk.safetyWarning,
        ...(risk.safetyReason ? { safetyReason: risk.safetyReason } : {}),
      }),
      userRepository.findById(userId),
      userRepository.findById(peerId),
    ]);

    const senderName = sender?.displayName ?? 'New message';
    const payload = {
      id: message.id,
      matchId: message.matchId,
      senderId: message.senderId,
      senderName,
      text: message.text,
      readBy: message.readBy,
      safetyWarning: message.safetyWarning,
      ...(message.safetyReason ? { safetyReason: message.safetyReason } : {}),
      createdAt: message.createdAt.toISOString(),
    };

    if (!created) {
      return payload;
    }

    await matchesRepository.markFirstMessageSent(matchId);

    emitToMatch(matchId, 'new_message', payload);
    emitToUser(peerId, 'new_message', payload);

    if (shouldSendNotification(peer, 'messages', { matchId })) {
      void sendExpoPushNotification({
        pushToken: peer!.pushToken!,
        title: senderName,
        body: message.text,
        data: { matchId, senderId: userId, messageId: message.id },
      });
    }

    return payload;
  },
};