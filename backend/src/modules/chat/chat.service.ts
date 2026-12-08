import { emitToMatch, emitToUser } from '../../realtime/socket.js';
import { sendExpoPushNotification } from '../../services/pushNotifications.js';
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
        createdAt: m.createdAt.toISOString(),
      })),
      nextCursor: result.nextCursor,
    };
  },

  async sendMessage(userId: string, matchId: string, text: string) {
    const match = await ensureActiveMatch(matchId, userId);
    const peerId = match.users[0] === userId ? match.users[1] : match.users[0];
    const risk = detectChatSafetyRisk(text);

    const [message, sender, peer] = await Promise.all([
      chatRepository.createMessage({
        matchId,
        senderId: userId,
        text,
        safetyWarning: risk.safetyWarning,
        ...(risk.safetyReason ? { safetyReason: risk.safetyReason } : {}),
      }),
      userRepository.findById(userId),
      userRepository.findById(peerId),
    ]);

    await matchesRepository.markFirstMessageSent(matchId);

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

    emitToMatch(matchId, 'new_message', payload);
    emitToUser(peerId, 'new_message', payload);

    if (peer?.pushToken && peer.settings?.notifications?.messages !== false) {
      void sendExpoPushNotification({
        pushToken: peer.pushToken,
        title: senderName,
        body: message.text,
        data: { matchId, senderId: userId },
      });
    }

    return payload;
  },
};
