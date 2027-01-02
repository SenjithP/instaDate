import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CanvasSurface } from '../../components/games/canvas/CanvasSurface';
import { SendArrowIcon } from '../../components/AppIcons';
import { MediaPromptsBackground } from '../../components/MediaPromptsBackground';
import { CheckBadgeIcon } from '../../components/MediaPromptsIcons';
import { BackArrowIcon } from '../../components/aboutMe/AboutMeIcons';
import { DateFeedbackModal } from '../../components/dates/DateFeedbackModal';
import { QuickCheckInModal } from '../../components/dates/QuickCheckInModal';
import { GameInvitationCard } from '../../components/games/GameInvitationCard';
import { PlayTogetherSheet } from '../../components/games/PlayTogetherSheet';
import { useAuth } from '../../context/AuthContext';
import { gamesApi, type GameInvitationRecord } from '../../services/games';
import { ApiError } from '../../services/apiClient';
import {
  datingApi,
  type ChatMessage,
  type DateInviteRecord,
} from '../../services/datingApi';
import { setActiveChatMatchId } from '../../services/localNotifications';
import { draftStorage } from '../../services/draftStorage';
import { getConnectedSocket } from '../../services/socketClient';
import { colors, fonts } from '../../theme/tokens';

const DEFAULT_ICEBREAKERS = [
  'What brought you to this neighborhood today?',
  'Coffee, a quick walk, or a bite — what sounds best?',
  'What is the highlight of your week so far?',
];

function createClientMessageId(seq: number): string {
  return `client_${Date.now()}_${seq}_${Math.random().toString(36).slice(2, 8)}`;
}

export default function ChatRoomRoute() {
  const { matchId, peerId, peerName, dateId, distanceBand, verified } =
    useLocalSearchParams<{
      matchId: string;
      peerId?: string;
      peerName?: string;
      dateId?: string;
      distanceBand?: string;
      verified?: string;
    }>();
  const insets = useSafeAreaInsets();
  const { user } = useAuth();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [resolvedPeerId, setResolvedPeerId] = useState(peerId ?? '');
  const [resolvedPeerName, setResolvedPeerName] = useState(peerName ?? '');
  const [draftHydrated, setDraftHydrated] = useState(false);
  const [chatAuthorized, setChatAuthorized] = useState(false);
  const [loadRetryTick, setLoadRetryTick] = useState(0);
  const [playSheetOpen, setPlaySheetOpen] = useState(false);
  const [matchGameInvite, setMatchGameInvite] = useState<GameInvitationRecord | null>(null);
  const sendingIdsRef = useRef<Set<string>>(new Set());
  const draftRevisionRef = useRef(0);
  const inputTextRef = useRef('');
  const failedMessagesRef = useRef<Map<string, { text: string; clientMessageId: string }>>(new Map());
  const tempIdCounter = useRef(0);
  const hydratedRecoveryKeyRef = useRef<string | null>(null);
  const userEditedInputRef = useRef(false);
  const socketRef = useRef<Awaited<ReturnType<typeof getConnectedSocket>> | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isTypingEmittedRef = useRef(false);

  const currentUserId = user?.id;

  const seenTurnKeysRef = useRef<Set<string>>(new Set());
  const [gameTurnAlert, setGameTurnAlert] = useState<{
    sessionId: string;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (!matchId || !currentUserId) return;
    let active = true;
    const refreshGameRecovery = async () => {
      try {
        const res = await gamesApi.getActiveRecovery();
        if (!active) return;
        const found = res.invitations.find((i) => i.matchId === matchId) ?? null;
        setMatchGameInvite(found);
        // Restore pending G69 turn alert across reloads, reconnects & foregrounding
        const pendingTreasure = (res.sessions ?? []).find((s) => {
          if (s.matchId !== matchId || s.status !== 'ACTIVE' || s.gameId !== 'G69') {
            return false;
          }
          const tr = (s.publicState as Record<string, unknown> | undefined)?.treasure as
            | { phase?: string; currentTurnUserId?: string | null }
            | undefined;
          return tr?.phase === 'SEARCHING' && tr.currentTurnUserId === currentUserId;
        });
        if (pendingTreasure) {
          setGameTurnAlert({
            sessionId: pendingTreasure.id,
            message: 'Your turn in Hidden Treasure Grid!',
          });
        } else {
          setGameTurnAlert(null);
        }
      } catch {
        // Non-blocking
      }
    };
    void refreshGameRecovery();

    let cleanup: (() => void) | undefined;
    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !active) return;
      const onInvite = (payload: { invitation?: GameInvitationRecord }) => {
        if (payload?.invitation?.matchId === matchId) {
          setMatchGameInvite(payload.invitation);
        }
      };
      const onTurn = (payload: {
        sessionId?: string;
        matchId?: string;
        turnKey?: string;
        message?: string;
      }) => {
        if (!payload?.sessionId) return;
        // Strict match scoping so alerts never appear in the wrong chat
        if (payload.matchId && payload.matchId !== matchId) return;
        const key = `${payload.sessionId}-${payload.turnKey ?? payload.message ?? ''}`;
        if (seenTurnKeysRef.current.has(key)) return;
        seenTurnKeysRef.current.add(key);
        setGameTurnAlert({
          sessionId: payload.sessionId,
          message: payload.message ?? 'It is your turn!',
        });
      };
      const onGameEnded = (payload: { sessionId?: string }) => {
        if (payload?.sessionId) {
          setGameTurnAlert((prev) =>
            prev?.sessionId === payload.sessionId ? null : prev
          );
        }
      };
      const onStateSync = (payload: {
        sessionId?: string;
        publicState?: Record<string, unknown>;
      }) => {
        if (!payload?.sessionId) return;
        const tr = payload.publicState?.treasure as
          | { phase?: string; currentTurnUserId?: string | null }
          | undefined;
        if (!tr) return;
        if (tr.phase !== 'SEARCHING' || tr.currentTurnUserId !== currentUserId) {
          setGameTurnAlert((prev) =>
            prev?.sessionId === payload.sessionId ? null : prev
          );
        }
      };
      const onReconnect = () => {
        void refreshGameRecovery();
      };
      sock.on('game:invite', onInvite);
      sock.on('game:invite_updated', onInvite);
      sock.on('game:turn_notification', onTurn);
      sock.on('game:ended', onGameEnded);
      sock.on('game:state_sync', onStateSync);
      sock.on('connect', onReconnect);
      cleanup = () => {
        sock.off('game:invite', onInvite);
        sock.off('game:invite_updated', onInvite);
        sock.off('game:turn_notification', onTurn);
        sock.off('game:ended', onGameEnded);
        sock.off('game:state_sync', onStateSync);
        sock.off('connect', onReconnect);
      };
    })();
    return () => {
      active = false;
      cleanup?.();
    };
  }, [currentUserId, matchId]);

  const handleRespondGameInvite = async (
    invitationId: string,
    action: 'ACCEPT' | 'DECLINE' | 'CANCEL'
  ) => {
    try {
      const res = await gamesApi.respondInvitation(invitationId, action);
      setMatchGameInvite(res.invitation);
      if (action === 'ACCEPT' && (res.session?.id ?? res.invitation.sessionId)) {
        router.push(
          `/play/lobby/${res.session?.id ?? res.invitation.sessionId}` as never
        );
      } else if (action === 'DECLINE' && matchId) {
        router.push(`/play/declined?matchId=${encodeURIComponent(matchId)}` as never);
      }
    } catch (err) {
      Alert.alert(
        'Game invite error',
        err instanceof Error ? err.message : 'Unable to respond to invitation'
      );
    }
  };

  const persistChatDraft = useCallback(
    (text: string) => {
      if (!currentUserId || !matchId) return;
      if (text.trim().length > 0) {
        void draftStorage.saveRecoveryContext({
          userId: currentUserId,
          route: `/chat/${matchId}`,
          conversationId: matchId,
          draftText: text,
        });
      } else {
        // A user deletion supersedes a pending send, but never a later edit.
        const revision = draftRevisionRef.current;
        void draftStorage.getRecoveryContext().then((ctx) => {
          if (
            revision === draftRevisionRef.current &&
            ctx?.userId === currentUserId &&
            ctx.conversationId === matchId
          ) {
            return draftStorage.clearRecoveryContext();
          }
        });
      }
    },
    [currentUserId, matchId]
  );

  // Keep inputTextRef in sync for async send completion checks
  useEffect(() => {
    inputTextRef.current = inputText;
  }, [inputText]);

  // Catch edits made before authorization. Later edits are saved by onChangeText.
  // Sending also empties the composer, but must keep the draft until acknowledged.
  useEffect(() => {
    if (draftHydrated && chatAuthorized && userEditedInputRef.current) {
      persistChatDraft(inputTextRef.current);
    }
  }, [draftHydrated, chatAuthorized, persistChatDraft]);
  const [loading, setLoading] = useState(true);
  const [peerTyping, setPeerTyping] = useState(false);
  const [pendingInvite, setPendingInvite] = useState<DateInviteRecord | null>(
    null
  );
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  // Retry destination chat hydration when connectivity returns after a transient error (FIX-05)
  useEffect(() => {
    if (chatAuthorized || loading) return;
    if (typeof window === 'undefined' || !window.addEventListener) return;
    const onOnline = () => {
      setLoadRetryTick((t) => t + 1);
    };
    window.addEventListener('online', onOnline);
    return () => window.removeEventListener('online', onOnline);
  }, [chatAuthorized, loading]);

  useFocusEffect(
    useCallback(() => {
      setActiveChatMatchId(matchId ?? null);
      return () => {
        setActiveChatMatchId(null);
      };
    }, [matchId])
  );

  useEffect(() => {
    if (!matchId || (peerId && peerName) || typeof datingApi.getMatches !== 'function') {
      return;
    }
    let active = true;
    void datingApi
      .getMatches()
      .then((res) => {
        if (!active) return;
        const all = [...res.activeMatches, ...res.confirmedDates];
        const found = all.find((m) => m.id === matchId);
        if (found?.peer) {
          if (!peerId && found.peer.id) setResolvedPeerId(found.peer.id);
          if (!peerName && found.peer.name) setResolvedPeerName(found.peer.name);
        }
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      active = false;
    };
  }, [matchId, peerId, peerName]);

  useEffect(() => {
    if (!matchId || typeof datingApi.getUpcomingDates !== 'function') return;
    let active = true;
    void datingApi
      .getUpcomingDates()
      .then((res) => {
        if (!active) return;
        const pending = (res.dates ?? []).find(
          (d) =>
            d.matchId === matchId &&
            (d.inviteStatus === 'PENDING' || d.inviteStatus === 'RESCHEDULED')
        );
        if (!pending) return;
        setPendingInvite({
          id: pending.dateId,
          matchId: pending.matchId,
          proposerId: pending.proposerId,
          recipientId:
            pending.proposerId === user?.id ? (peerId ?? '') : (user?.id ?? ''),
          spotName: pending.venue.name,
          spotCategory: pending.activity || 'Date',
          distanceKm: pending.distanceKm,
          scheduledTime: pending.scheduledTime,
          scheduledFor: pending.scheduledFor,
          expiresAt: pending.expiresAt,
          mode: pending.mode,
          activity: pending.activity,
          budgetTier: pending.budgetTier,
          address: pending.venue.address,
          hours: pending.venue.hours,
          accessibility: pending.venue.accessibility,
          lat: pending.venue.lat,
          lng: pending.venue.lng,
          provider: pending.venue.provider,
          status: pending.inviteStatus,
          version: pending.version,
          revisionCount: pending.revisionCount,
          datePlanId: pending.planId,
        });
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      active = false;
    };
  }, [matchId, peerId, user?.id]);

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    void datingApi
      .getMessages(matchId)
      .then(async (res) => {
        if (!active) return;
        setMessages(res.messages);
        setChatAuthorized(true);
        // Only hydrate unsent draft AFTER authoritative conversation authorization succeeds
        if (user?.id) {
          const ctx = await draftStorage.getRecoveryContext();
          const matchingCtx =
            ctx && ctx.userId === user.id && ctx.conversationId === matchId ? ctx : null;
          if (active && matchingCtx?.draftText && !userEditedInputRef.current) {
            const recoveryKey = `${user.id}:${matchId}:${matchingCtx.savedAt}`;
            if (hydratedRecoveryKeyRef.current !== recoveryKey) {
              hydratedRecoveryKeyRef.current = recoveryKey;
              setInputText(matchingCtx.draftText);
            }
          }
          if (active && matchingCtx?.pendingRecovery) {
            const latestCtx = await draftStorage.getRecoveryContext();
            if (
              latestCtx &&
              latestCtx.userId === matchingCtx.userId &&
              latestCtx.conversationId === matchingCtx.conversationId &&
              latestCtx.draftText === matchingCtx.draftText
            ) {
              await draftStorage.acknowledgeRecoveryCompletion({
                userId: latestCtx.userId,
                route: latestCtx.route,
                savedAt: latestCtx.savedAt,
                conversationId: latestCtx.conversationId,
                draftText: latestCtx.draftText,
              });
            }
          }
        }
      })
      .catch(async (err) => {
        if (!active) return;
        setChatAuthorized(false);
        // Only clear draft on confirmed permanent authz failure (400/403/404/410/blocked/unmatched).
        // Transient network/timeout/5xx errors MUST preserve the draft and pendingRecovery for retry!
        const isPermanent =
          err instanceof ApiError &&
          (err.status === 400 ||
            err.status === 403 ||
            err.status === 404 ||
            err.status === 410 ||
            err.code === 'BLOCKED' ||
            err.code === 'USER_BLOCKED' ||
            err.code === 'MATCH_NOT_FOUND' ||
            err.code === 'NOT_FOUND' ||
            err.code === 'FORBIDDEN' ||
            err.code === 'UNMATCHED' ||
            err.code === 'VALIDATION_ERROR');
        if (isPermanent) {
          const ctx = await draftStorage.getRecoveryContext();
          if (ctx && ctx.conversationId === matchId) {
            await draftStorage.clearRecoveryContext();
          }
        }
      })
      .finally(() => {
        if (active) {
          if (user?.id) {
            setDraftHydrated(true);
          }
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [matchId, user?.id, loadRetryTick]);

  useEffect(() => {
    if (!matchId || (peerId && peerName) || typeof datingApi.getMatches !== 'function') {
      return;
    }
    let active = true;
    void datingApi
      .getMatches()
      .then((res) => {
        if (!active) return;
        const all = [...res.activeMatches, ...res.confirmedDates];
        const found = all.find((m) => m.id === matchId);
        if (found?.peer) {
          if (!peerId && found.peer.id) setResolvedPeerId(found.peer.id);
          if (!peerName && found.peer.name) setResolvedPeerName(found.peer.name);
        }
      })
      .catch(() => {
        // Non-blocking fallback
      });
    return () => {
      active = false;
    };
  }, [matchId, peerId, peerName]);

  useEffect(() => {
    if (!matchId) return;
    let mounted = true;
    let cleanup: (() => void) | undefined;

    async function setupSocket() {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;
      socketRef.current = sock;

      sock.emit('join_match', { matchId });
      sock.emit('read_receipt', { matchId });

      const onNewMessage = (msg: ChatMessage) => {
        if (msg.matchId !== matchId) return;
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
        );
        if (msg.senderId !== user?.id) {
          sock.emit('read_receipt', { matchId, messageId: msg.id });
        }
      };

      const onReadReceipt = (payload: {
        matchId: string;
        userId: string;
        messageId?: string;
      }) => {
        if (payload.matchId !== matchId || !payload.userId) return;
        setMessages((prev) =>
          prev.map((m) =>
            m.readBy?.includes(payload.userId)
              ? m
              : { ...m, readBy: [...(m.readBy ?? []), payload.userId] }
          )
        );
      };

      const onTyping = (payload: {
        matchId: string;
        userId: string;
        isTyping: boolean;
      }) => {
        if (payload.matchId === matchId && payload.userId !== user?.id) {
          setPeerTyping(payload.isTyping);
        }
      };

      const onDateUpdate = (payload: {
        matchId: string;
        dateInvite?: DateInviteRecord;
      }) => {
        if (payload.matchId === matchId && payload.dateInvite) {
          setPendingInvite(payload.dateInvite);
          if (payload.dateInvite.status === 'ACCEPTED') {
            router.replace(
              `/date-confirmed?dateId=${encodeURIComponent(payload.dateInvite.id)}&matchId=${encodeURIComponent(matchId)}` as never
            );
          } else if (
            payload.dateInvite.status === 'DECLINED' ||
            payload.dateInvite.status === 'EXPIRED' ||
            payload.dateInvite.status === 'CANCELLED'
          ) {
            router.replace(
              `/date-outcome?status=${payload.dateInvite.status}&matchId=${encodeURIComponent(matchId)}&peerName=${encodeURIComponent(peerName ?? 'your match')}` as never
            );
          }
        }
      };

      sock.on('new_message', onNewMessage);
      sock.on('read_receipt', onReadReceipt);
      sock.on('typing', onTyping);
      sock.on('date_invite_updated', onDateUpdate);

      cleanup = () => {
        if (typingTimeoutRef.current) {
          clearTimeout(typingTimeoutRef.current);
          typingTimeoutRef.current = null;
        }
        if (isTypingEmittedRef.current) {
          sock.emit('typing', { matchId, isTyping: false });
          isTypingEmittedRef.current = false;
        }
        sock.off('new_message', onNewMessage);
        sock.off('read_receipt', onReadReceipt);
        sock.off('typing', onTyping);
        sock.off('date_invite_updated', onDateUpdate);
        if (socketRef.current === sock) {
          socketRef.current = null;
        }
      };
    }

    void setupSocket();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [matchId, user?.id, peerName]);

  const emitTypingStatus = (isTyping: boolean) => {
    if (!matchId || !socketRef.current) return;
    if (isTypingEmittedRef.current === isTyping) return;
    isTypingEmittedRef.current = isTyping;
    socketRef.current.emit('typing', { matchId, isTyping });
  };

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !matchId) return;

    if (typingTimeoutRef.current) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    emitTypingStatus(false);

    tempIdCounter.current += 1;
    const tempId = `temp_${tempIdCounter.current}`;
    const clientMessageId = createClientMessageId(tempIdCounter.current);

    const sentRevision = ++draftRevisionRef.current;
    sendingIdsRef.current.add(tempId);

    setMessages((prev) => [...prev, {
      id: tempId,
      matchId: matchId,
      senderId: user?.id ?? '',
      text: trimmed,
      readBy: [user?.id ?? ''],
      createdAt: new Date().toISOString(),
      isFailed: false,
    }]);

    inputTextRef.current = '';
    setInputText('');

    try {
      const res = await datingApi.sendMessage(matchId, trimmed, clientMessageId);
      if (user?.id && draftRevisionRef.current === sentRevision) {
        const ctx = await draftStorage.getRecoveryContext();
        if (
          ctx &&
          ctx.userId === user.id &&
          ctx.conversationId === matchId &&
          !ctx.pendingRecovery &&
          (!ctx.draftText || ctx.draftText.trim() === trimmed) &&
          draftRevisionRef.current === sentRevision
        ) {
          await draftStorage.clearRecoveryContext();
        }
      }
      setMessages((prev) => {
        const withoutServerDup = prev.filter((m) => m.id !== res.message.id);
        const hasTemp = withoutServerDup.some((m) => m.id === tempId);
        return hasTemp
          ? withoutServerDup.map((m) => (m.id === tempId ? res.message : m))
          : [...withoutServerDup, res.message];
      });
    } catch (err) {
      const isSessionExpired =
        err instanceof ApiError &&
        (err.status === 401 || err.code === 'SESSION_EXPIRED');
      if (isSessionExpired) {
        if (user?.id && draftRevisionRef.current === sentRevision) {
          await draftStorage.saveRecoveryContext({
            userId: user.id,
            route: `/chat/${matchId}`,
            conversationId: matchId,
            draftText: trimmed,
            pendingRecovery: true,
          });
        }
        return;
      }
      setMessages((prev) => prev.map((m) =>
        m.id === tempId ? { ...m, isFailed: true } : m
      ));
      failedMessagesRef.current.set(tempId, { text: trimmed, clientMessageId });
      Alert.alert(
        'Failed to send',
        'Could not deliver your message. Check your connection and try again.',
        [{ text: 'Retry', onPress: () => retryFailedMessage(tempId) }, { text: 'Cancel' }]
      );
    } finally {
      sendingIdsRef.current.delete(tempId);
    }
  };

  const retryFailedMessage = async (tempId: string) => {
    const failed = failedMessagesRef.current.get(tempId);
    if (!failed || !matchId || sendingIdsRef.current.has(tempId)) return;

    sendingIdsRef.current.add(tempId);
    setMessages((prev) =>
      prev.map((m) => (m.id === tempId ? { ...m, isFailed: false } : m))
    );
    try {
      const res = await datingApi.sendMessage(
        matchId,
        failed.text,
        failed.clientMessageId
      );
      setMessages((prev) => {
        const withoutServerDup = prev.filter((m) => m.id !== res.message.id);
        const hasTemp = withoutServerDup.some((m) => m.id === tempId);
        return hasTemp
          ? withoutServerDup.map((m) => (m.id === tempId ? res.message : m))
          : [...withoutServerDup, res.message];
      });
      failedMessagesRef.current.delete(tempId);
    } catch {
      setMessages((prev) =>
        prev.map((m) => (m.id === tempId ? { ...m, isFailed: true } : m))
      );
      Alert.alert('Retry failed', 'Please try again later.');
    } finally {
      sendingIdsRef.current.delete(tempId);
    }
  };

  const handleAcceptInvite = async () => {
    if (!pendingInvite) return;
    if (typeof pendingInvite.version !== 'number' || pendingInvite.version < 1) {
      Alert.alert(
        'Proposal outdated',
        'Please review the latest date proposal before accepting.'
      );
      return;
    }
    try {
      const res = await datingApi.respondToDateInvite(pendingInvite.id, {
        action: 'ACCEPT',
        version: pendingInvite.version,
      });
      setPendingInvite(res.dateInvite);
      if (res.dateInvite.status === 'ACCEPTED') {
        router.replace(
          `/date-confirmed?dateId=${encodeURIComponent(res.dateInvite.id)}&matchId=${encodeURIComponent(matchId ?? '')}` as never
        );
      }
    } catch (err) {
      Alert.alert(
        'Cannot accept invite',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  const handleDeclineInvite = async () => {
    if (!pendingInvite) return;
    try {
      const res = await datingApi.respondToDateInvite(pendingInvite.id, {
        action: 'DECLINE',
        version: pendingInvite.version ?? 1,
      });
      setPendingInvite(res.dateInvite);
      router.replace(
        `/date-outcome?status=DECLINED&matchId=${encodeURIComponent(matchId ?? '')}&peerName=${encodeURIComponent(peerName ?? 'your match')}` as never
      );
    } catch (err) {
      Alert.alert(
        'Cannot decline invite',
        err instanceof Error ? err.message : 'Please try again.'
      );
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <View style={[styles.header, { paddingTop: insets.top + 10 }]}>
        <Pressable
          onPress={() => router.back()}
          style={styles.iconBtn}
          hitSlop={10}
        >
          <BackArrowIcon size={20} color={colors.brandPrimary} />
        </Pressable>

        <View style={styles.headerCenter}>
          <View style={styles.headerNameRow}>
            <Text style={styles.headerName}>{peerName ?? (resolvedPeerName || 'Match')}</Text>
            {verified === 'true' ? (
              <CheckBadgeIcon size={16} color="#16A34A" />
            ) : null}
          </View>
          <Text style={styles.headerMeta}>
            {peerTyping ? 'typing...' : distanceBand ? `${distanceBand} away` : ''}
          </Text>
        </View>

        <View style={styles.headerRight}>
          <Pressable
            onPress={() => setPlaySheetOpen(true)}
            style={styles.checkInChip}
            accessibilityLabel="Play Together"
          >
            <Text style={styles.checkInText}>Play</Text>
          </Pressable>
          {dateId && (
            <Pressable
              onPress={() => setCheckInOpen(true)}
              style={styles.checkInChip}
            >
              <Text style={styles.checkInText}>Check-in</Text>
            </Pressable>
          )}
          <Pressable
            onPress={() =>
              router.push(
                `/chat-options?peerId=${encodeURIComponent(peerId ?? resolvedPeerId)}&peerName=${encodeURIComponent(peerName ?? (resolvedPeerName || 'Match'))}&matchId=${encodeURIComponent(matchId ?? '')}`
              )
            }
            style={styles.iconBtn}
            accessibilityLabel="Chat options"
          >
            <Text style={styles.menuDots}>⋮</Text>
          </Pressable>
        </View>
      </View>

      {/* Top Safety Banner */}
      <View style={styles.safetyBanner}>
        <Text style={styles.safetyBannerText}>
          Never share OTPs, money or home address.
        </Text>
      </View>

      {pendingInvite &&
        (pendingInvite.status === 'PENDING' ||
          pendingInvite.status === 'RESCHEDULED') && (() => {
            const canRespond = pendingInvite.proposerId
              ? pendingInvite.proposerId !== user?.id
              : pendingInvite.recipientId === user?.id;
            const metaLine = [
              pendingInvite.activity,
              pendingInvite.budgetTier,
              pendingInvite.address,
            ]
              .filter(Boolean)
              .join(' · ');
            return (
              <View style={styles.inviteBanner} testID="chat-invite-banner">
                <Text style={styles.inviteTitle}>
                  Date proposal · {pendingInvite.spotName} ({pendingInvite.scheduledFor ? new Date(pendingInvite.scheduledFor).toLocaleString() : pendingInvite.scheduledTime}) · v{pendingInvite.version}
                </Text>
                {metaLine ? (
                  <Text style={styles.inviteTitle}>{metaLine}</Text>
                ) : null}
                {canRespond ? (
                  <View style={styles.inviteActions}>
                    <Pressable
                      testID="chat-invite-accept"
                      onPress={() => void handleAcceptInvite()}
                      style={styles.acceptBtn}
                    >
                      <Text style={styles.acceptBtnText}>Accept</Text>
                    </Pressable>
                    <Pressable
                      testID="chat-invite-counter"
                      onPress={() =>
                        router.push(
                          `/counter-proposal?dateId=${encodeURIComponent(pendingInvite.id)}&matchId=${encodeURIComponent(matchId ?? '')}` as never
                        )
                      }
                      style={styles.reschedBtn}
                    >
                      <Text style={styles.reschedBtnText}>Counter</Text>
                    </Pressable>
                    <Pressable
                      testID="chat-invite-decline"
                      onPress={() => void handleDeclineInvite()}
                      style={styles.reschedBtn}
                    >
                      <Text style={styles.reschedBtnText}>Decline</Text>
                    </Pressable>
                  </View>
                ) : (
                  <Text style={styles.inviteTitle}>Waiting for their response</Text>
                )}
              </View>
            );
          })()}

      {matchGameInvite && currentUserId && (
        <GameInvitationCard
          invitation={matchGameInvite}
          currentUserId={currentUserId}
          onRespond={(id, action) => void handleRespondGameInvite(id, action)}
        />
      )}

      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.messagesScroll}
        >
          {loading ? (
            <ActivityIndicator size="large" color={colors.brandPrimary} />
          ) : (
            <>
              {messages.length === 0 ? (
                <View style={styles.icebreakersWrap}>
                  <Text style={styles.icebreakersTitle}>
                    Smart Icebreakers (tap to send)
                  </Text>
                  {DEFAULT_ICEBREAKERS.map((prompt) => (
                    <Pressable
                      key={prompt}
                      onPress={() => {
                        if (!matchId) return;
                        void datingApi
                          .sendMessage(matchId, prompt)
                          .then((res) => {
                            setMessages((prev) =>
                              prev.some((m) => m.id === res.message.id)
                                ? prev
                                : [...prev, res.message]
                            );
                          })
                          .catch(() => {
                            Alert.alert('Failed to send', 'Could not send icebreaker. Please try again.');
                          });
                      }}
                      style={styles.icebreakerChip}
                    >
                      <Text style={styles.icebreakerText}>{prompt}</Text>
                    </Pressable>
                  ))}
                </View>
              ) : null}

              {messages.map((msg) => {
                const isMine = msg.senderId === user?.id;
                const isReadByPeer = Boolean(
                  msg.readBy?.some((id) => id && id !== msg.senderId)
                );
                const isFailed = msg.isFailed && isMine;
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.bubble,
                      isMine ? styles.bubbleMine : styles.bubbleTheirs,
                      isFailed && styles.bubbleFailed,
                    ]}
                  >
                    {msg.canvasArtwork && (
                      <View
                        style={{
                          width: 180,
                          borderRadius: 12,
                          overflow: 'hidden',
                          backgroundColor: '#FFFFFF',
                          marginBottom: 6,
                          borderWidth: 1,
                          borderColor: '#FED7AA',
                        }}
                        testID="chat-canvas-artwork"
                      >
                        <CanvasSurface
                          strokes={msg.canvasArtwork.topStrokes}
                          canDraw={false}
                          aspectRatio={1.25}
                          testID="chat-canvas-artwork-top"
                        />
                        <CanvasSurface
                          strokes={msg.canvasArtwork.bottomStrokes}
                          canDraw={false}
                          aspectRatio={1.25}
                          testID="chat-canvas-artwork-bottom"
                        />
                      </View>
                    )}
                    <Text
                      style={[
                        styles.bubbleText,
                        isMine ? styles.bubbleTextMine : styles.bubbleTextTheirs,
                        isFailed && styles.bubbleTextFailed,
                      ]}
                    >
                      {msg.text}
                    </Text>
                    {isMine && (
                      <Text style={[styles.readReceipts, isReadByPeer && styles.readReceiptsRead]}>
                        {isReadByPeer ? '✓✓' : '✓'}
                      </Text>
                    )}
                    {isFailed && (
                      <Pressable
                        onPress={() => retryFailedMessage(msg.id)}
                        style={styles.retryBtn}
                      >
                        <Text style={styles.retryText}>Retry</Text>
                      </Pressable>
                    )}
                    {msg.safetyWarning ? (
                      <View style={styles.msgWarningBox}>
                        <Text style={styles.msgWarningText}>
                          ⚠ {msg.safetyReason ?? 'Safety reminder: keep personal & payment info private.'}
                        </Text>
                      </View>
                    ) : null}
                  </View>
                );
              })}
            </>
          )}
        </ScrollView>

        {messages.length > 0 && matchId ? (
          <View style={styles.quickActionsBar}>
            <View style={styles.quickActionsRow}>
              <Pressable
                onPress={() =>
                  router.push(
                    `/location-share/${encodeURIComponent(matchId)}?peerName=${encodeURIComponent(peerName ?? 'Match')}` as never
                  )
                }
                style={styles.quickActionGreen}
              >
                <Text style={styles.quickActionGreenText}>Share location</Text>
              </Pressable>
              <Pressable
                onPress={() =>
                  router.push(
                    `/meet-now/${encodeURIComponent(matchId)}?peerName=${encodeURIComponent(peerName ?? 'Match')}` as never
                  )
                }
                style={styles.quickActionPurple}
              >
                <Text style={styles.quickActionPurpleText}>Meet now</Text>
              </Pressable>
            </View>
            <Text style={styles.quickActionsCaption}>
              Location needs BOTH of you to agree.
            </Text>
          </View>
        ) : null}

        <View
          style={[
            styles.inputBar,
            { paddingBottom: Math.max(insets.bottom, 12) + 6 },
          ]}
        >
          <TextInput
            value={inputText}
            onChangeText={(txt) => {
              draftRevisionRef.current += 1;
              userEditedInputRef.current = true;
              inputTextRef.current = txt;
              setInputText(txt);
              if (draftHydrated && chatAuthorized) {
                persistChatDraft(txt);
              }
              if (txt.trim().length > 0) {
                emitTypingStatus(true);
                if (typingTimeoutRef.current) {
                  clearTimeout(typingTimeoutRef.current);
                }
                typingTimeoutRef.current = setTimeout(() => {
                  emitTypingStatus(false);
                }, 2500);
              } else {
                if (typingTimeoutRef.current) {
                  clearTimeout(typingTimeoutRef.current);
                  typingTimeoutRef.current = null;
                }
                emitTypingStatus(false);
              }
            }}
            placeholder="Type a message..."
            placeholderTextColor="#9A71C4"
            style={styles.input}
          />
          <Pressable
            onPress={() => void handleSend()}
            style={styles.sendBtn}
            accessibilityLabel="Send message"
          >
            <SendArrowIcon size={18} color="#FFFFFF" />
          </Pressable>
        </View>
      </KeyboardAvoidingView>

      {gameTurnAlert && (
        <Pressable
          accessibilityRole="button"
          onPress={() => {
            const sid = gameTurnAlert.sessionId;
            setGameTurnAlert(null);
            router.push(`/play/session/${encodeURIComponent(sid)}` as never);
          }}
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 84,
            backgroundColor: '#EA580C',
            borderRadius: 12,
            paddingHorizontal: 14,
            paddingVertical: 10,
          }}
          testID="game-turn-banner"
        >
          <Text style={{ color: '#FFFFFF', fontWeight: '700', textAlign: 'center' }}>
            {gameTurnAlert.message} — Tap to play
          </Text>
        </Pressable>
      )}

      {matchId && (
        <PlayTogetherSheet
          visible={playSheetOpen}
          matchId={matchId}
          onClose={() => setPlaySheetOpen(false)}
          onInvited={(invitationId) => {
            void gamesApi
              .getInvitation(invitationId)
              .then((res) => setMatchGameInvite(res.invitation))
              .catch(() => undefined);
          }}
        />
      )}

      <QuickCheckInModal
        visible={checkInOpen}
        dateId={dateId ?? null}
        onClose={() => {
          setCheckInOpen(false);
          if (dateId) setFeedbackOpen(true);
        }}
      />

      <DateFeedbackModal
        visible={feedbackOpen}
        dateId={dateId ?? null}
        onClose={() => setFeedbackOpen(false)}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EAD7FC',
  },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerName: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  typingText: {
    fontFamily: fonts.medium,
    fontSize: 11.5,
    color: colors.brandSecondary,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  checkInChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#F3E7FE',
  },
  checkInText: {
    fontFamily: fonts.bold,
    fontSize: 11.5,
    color: colors.brandPrimary,
  },
  inviteBanner: {
    margin: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 12,
  },
  inviteTitle: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
  inviteActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
  },
  acceptBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
  },
  acceptBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: '#FFFFFF',
  },
  reschedBtn: {
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: 999,
    backgroundColor: '#F3E7FE',
  },
  reschedBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12.5,
    color: colors.brandPrimary,
  },
  messagesScroll: {
    padding: 16,
    gap: 10,
  },
  bubble: {
    maxWidth: '78%',
    borderRadius: 18,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  bubbleMine: {
    alignSelf: 'flex-end',
    backgroundColor: colors.brandPrimary,
  },
  bubbleTheirs: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
  },
  bubbleFailed: {
    backgroundColor: '#FEF2F2',
    borderColor: '#FCA5A0',
  },
  bubbleText: {
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  bubbleTextMine: {
    color: '#FFFFFF',
  },
  bubbleTextFailed: {
    color: '#991B1B',
  },
  bubbleTextTheirs: {
    color: colors.textPrimary,
  },
  readReceipts: {
    marginTop: 4,
    alignSelf: 'flex-end',
    fontSize: 11,
    color: '#FFFFFF80',
  },
  readReceiptsRead: {
    color: '#FFFFFF',
  },
  retryBtn: {
    marginTop: 4,
    alignSelf: 'flex-end',
    paddingHorizontal: 8,
    paddingVertical: 2,
    backgroundColor: '#DCFCE7',
    borderRadius: 4,
  },
  retryText: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: '#15803D',
  },
  inputBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 8,
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    borderTopWidth: 1,
    borderTopColor: '#EAD7FC',
  },
  input: {
    flex: 1,
    minHeight: 42,
    borderRadius: 21,
    backgroundColor: '#F6EEFE',
    paddingHorizontal: 16,
    fontFamily: fonts.medium,
    fontSize: 14,
    color: colors.textPrimary,
  },
  sendBtn: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  headerNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  headerMeta: {
    fontFamily: fonts.semiBold,
    fontSize: 11,
    color: colors.textMuted,
  },
  menuDots: {
    fontFamily: fonts.extraBold,
    fontSize: 20,
    color: colors.brandPrimary,
    lineHeight: 22,
  },
  safetyBanner: {
    backgroundColor: '#FEF3C7',
    paddingVertical: 7,
    paddingHorizontal: 14,
    borderBottomWidth: 1,
    borderBottomColor: '#FDE68A',
  },
  safetyBannerText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#92400E',
    textAlign: 'center',
  },
  icebreakersWrap: {
    paddingVertical: 14,
    gap: 8,
  },
  icebreakersTitle: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 4,
  },
  icebreakerChip: {
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 14,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  icebreakerText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  msgWarningBox: {
    marginTop: 6,
    backgroundColor: '#FEF2F2',
    borderRadius: 8,
    padding: 6,
  },
  msgWarningText: {
    fontFamily: fonts.bold,
    fontSize: 11,
    color: '#B91C1C',
  },
  quickActionsBar: {
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderTopWidth: 1,
    borderTopColor: '#EAD7FC',
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
  },
  quickActionsRow: {
    flexDirection: 'row',
    gap: 10,
  },
  quickActionGreen: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    backgroundColor: '#DCFCE7',
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickActionGreenText: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: '#15803D',
  },
  quickActionPurple: {
    flex: 1,
    height: 38,
    borderRadius: 19,
    backgroundColor: colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  quickActionPurpleText: {
    fontFamily: fonts.extraBold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  quickActionsCaption: {
    fontFamily: fonts.regular,
    fontSize: 11,
    color: colors.textMuted,
    textAlign: 'center',
    marginTop: 4,
  },
});
