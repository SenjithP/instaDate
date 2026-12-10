import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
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
import { SendArrowIcon, ShieldIcon } from '../../components/AppIcons';
import { MediaPromptsBackground } from '../../components/MediaPromptsBackground';
import { CheckBadgeIcon } from '../../components/MediaPromptsIcons';
import { BackArrowIcon } from '../../components/aboutMe/AboutMeIcons';
import { DateFeedbackModal } from '../../components/dates/DateFeedbackModal';
import { QuickCheckInModal } from '../../components/dates/QuickCheckInModal';
import { useAuth } from '../../context/AuthContext';
import {
  datingApi,
  type ChatMessage,
  type DateInviteRecord,
} from '../../services/datingApi';
import { setActiveChatMatchId } from '../../services/localNotifications';
import { proximityApi } from '../../services/proximityApi';
import { getConnectedSocket } from '../../services/socketClient';
import { colors, fonts } from '../../theme/tokens';

const DEFAULT_ICEBREAKERS = [
  'What brought you to this neighborhood today?',
  'Coffee, a quick walk, or a bite — what sounds best?',
  'What is the highlight of your week so far?',
];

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
  const [loading, setLoading] = useState(true);
  const [peerTyping, setPeerTyping] = useState(false);
  const [pendingInvite, setPendingInvite] = useState<DateInviteRecord | null>(
    null
  );
  const [checkInOpen, setCheckInOpen] = useState(false);
  const [feedbackOpen, setFeedbackOpen] = useState(false);

  useFocusEffect(
    useCallback(() => {
      setActiveChatMatchId(matchId ?? null);
      return () => {
        setActiveChatMatchId(null);
      };
    }, [matchId])
  );

  useEffect(() => {
    if (!matchId) return;
    let active = true;
    void datingApi
      .getMessages(matchId)
      .then((res) => {
        if (active) setMessages(res.messages);
      })
      .catch(() => {})
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [matchId]);

  useEffect(() => {
    if (!matchId) return;
    let mounted = true;
    let cleanup: (() => void) | undefined;

    async function setupSocket() {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;

      sock.emit('join_match', { matchId });
      sock.emit('read_receipt', { matchId });

      const onNewMessage = (msg: ChatMessage) => {
        if (msg.matchId !== matchId) return;
        setMessages((prev) =>
          prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]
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
        }
      };

      const onExpired = (payload: { matchId: string }) => {
        if (payload.matchId === matchId) {
          Alert.alert('Match expired', 'This 30-minute match timer expired.');
          router.replace('/(tabs)');
        }
      };

      sock.on('new_message', onNewMessage);
      sock.on('typing', onTyping);
      sock.on('date_invite_updated', onDateUpdate);
      sock.on('match_expired', onExpired);

      cleanup = () => {
        sock.off('new_message', onNewMessage);
        sock.off('typing', onTyping);
        sock.off('date_invite_updated', onDateUpdate);
        sock.off('match_expired', onExpired);
      };
    }

    void setupSocket();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [matchId, user?.id]);

  const handleSend = async () => {
    const trimmed = inputText.trim();
    if (!trimmed || !matchId) return;
    setInputText('');

    try {
      const res = await datingApi.sendMessage(matchId, trimmed);
      setMessages((prev) =>
        prev.some((m) => m.id === res.message.id)
          ? prev
          : [...prev, res.message]
      );
    } catch {
      setInputText(trimmed);
    }
  };

  const handleAcceptInvite = async () => {
    if (!pendingInvite) return;
    try {
      await datingApi.respondToDateInvite(pendingInvite.id, { action: 'ACCEPT' });
      setPendingInvite((p) => (p ? { ...p, status: 'ACCEPTED' } : p));
    } catch (err) {
      Alert.alert(
        'Cannot accept invite',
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
            <Text style={styles.headerName}>{peerName ?? 'Match'}</Text>
            {verified === 'true' ? (
              <CheckBadgeIcon size={16} color="#16A34A" />
            ) : null}
          </View>
          <Text style={styles.headerMeta}>
            {peerTyping ? 'typing...' : `${distanceBand ?? '~300 m'} away`}
          </Text>
        </View>

        <View style={styles.headerRight}>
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
              Alert.alert(
                peerName ?? 'Chat Options',
                'Manage this match or report a concern',
                [
                  {
                    text: 'Report / Block',
                    onPress: () =>
                      router.push(
                        peerId
                          ? `/report-block?targetUserId=${encodeURIComponent(peerId)}`
                          : '/safety-center'
                      ),
                  },
                  {
                    text: 'Unmatch',
                    style: 'destructive',
                    onPress: () => {
                      if (!matchId) return;
                      void proximityApi.unmatch(matchId).then(() => {
                        router.replace('/(tabs)/chats');
                      });
                    },
                  },
                  { text: 'Cancel', style: 'cancel' },
                ]
              )
            }
            style={styles.iconBtn}
            accessibilityLabel="Chat menu"
          >
            <Text style={styles.menuDots}>⋮</Text>
          </Pressable>
          <Pressable
            onPress={() =>
              router.push(
                peerId
                  ? `/report-block?targetUserId=${encodeURIComponent(peerId)}`
                  : '/safety-center'
              )
            }
            style={styles.iconBtn}
            accessibilityLabel="Safety and Report"
          >
            <ShieldIcon size={20} color={colors.brandPrimary} />
          </Pressable>
        </View>
      </View>

      {/* Top Safety Banner */}
      <View style={styles.safetyBanner}>
        <Text style={styles.safetyBannerText}>
          Never share OTPs, money or home address.
        </Text>
      </View>

      {pendingInvite && pendingInvite.status === 'PENDING' && (
        <View style={styles.inviteBanner}>
          <Text style={styles.inviteTitle}>
            Date invite · {pendingInvite.spotName} ({pendingInvite.scheduledTime})
          </Text>
          <View style={styles.inviteActions}>
            <Pressable
              onPress={() => void handleAcceptInvite()}
              style={styles.acceptBtn}
            >
              <Text style={styles.acceptBtnText}>Sounds good</Text>
            </Pressable>
            <Pressable
              onPress={() =>
                router.push(`/plan-date?matchId=${encodeURIComponent(matchId ?? '')}`)
              }
              style={styles.reschedBtn}
            >
              <Text style={styles.reschedBtnText}>Reschedule</Text>
            </Pressable>
          </View>
        </View>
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
                return (
                  <View
                    key={msg.id}
                    style={[
                      styles.bubble,
                      isMine ? styles.bubbleMine : styles.bubbleTheirs,
                    ]}
                  >
                    <Text
                      style={[
                        styles.bubbleText,
                        isMine ? styles.bubbleTextMine : styles.bubbleTextTheirs,
                      ]}
                    >
                      {msg.text}
                    </Text>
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
            onChangeText={setInputText}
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
  bubbleText: {
    fontFamily: fonts.medium,
    fontSize: 14,
  },
  bubbleTextMine: {
    color: '#FFFFFF',
  },
  bubbleTextTheirs: {
    color: colors.textPrimary,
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
