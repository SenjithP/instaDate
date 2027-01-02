import { router, useLocalSearchParams } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../../context/AuthContext';
import { gamesApi, type GameInvitationRecord } from '../../../services/games';
import { getConnectedSocket } from '../../../services/socketClient';
import { colors, fonts } from '../../../theme/tokens';

export default function GameInvitationScreen() {
  const insets = useSafeAreaInsets();
  const { invitationId } = useLocalSearchParams<{ invitationId: string }>();
  const { user } = useAuth();

  const [invitation, setInvitation] = useState<GameInvitationRecord | null>(null);
  const [remainingSec, setRemainingSec] = useState<number>(0);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadInvitation = useCallback(async () => {
    if (!invitationId) {
      setLoadError('Missing invitation identifier.');
      setLoading(false);
      return;
    }
    try {
      setLoading(true);
      setLoadError(null);
      const res = await gamesApi.getInvitation(String(invitationId));
      setInvitation(res.invitation);
      const diff = Math.max(
        0,
        Math.ceil((new Date(res.invitation.expiresAt).getTime() - Date.now()) / 1000)
      );
      setRemainingSec(diff);
      if (res.invitation.status === 'ACCEPTED' && res.invitation.sessionId) {
        router.replace(`/play/lobby/${res.invitation.sessionId}` as never);
      } else if (res.invitation.status === 'DECLINED') {
        router.replace(`/play/declined?matchId=${encodeURIComponent(res.invitation.matchId)}` as never);
      }
    } catch (err) {
      setLoadError(
        err instanceof Error ? err.message : 'Unable to load invitation'
      );
    } finally {
      setLoading(false);
    }
  }, [invitationId]);

  useEffect(() => {
    void loadInvitation();
  }, [loadInvitation]);

  useEffect(() => {
    const timer = setInterval(() => {
      setRemainingSec((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    let mounted = true;
    let cleanup: (() => void) | undefined;
    void (async () => {
      const sock = await getConnectedSocket();
      if (!sock || !mounted) return;
      const onUpdate = (payload: {
        invitation?: GameInvitationRecord;
        session?: { id: string };
      }) => {
        if (!payload?.invitation || payload.invitation.id !== invitationId) return;
        setInvitation(payload.invitation);
        if (payload.invitation.status === 'ACCEPTED' && (payload.session?.id ?? payload.invitation.sessionId)) {
          const sid = payload.session?.id ?? payload.invitation.sessionId;
          router.replace(`/play/lobby/${sid}` as never);
        } else if (payload.invitation.status === 'DECLINED') {
          router.replace(
            `/play/declined?matchId=${encodeURIComponent(payload.invitation.matchId)}` as never
          );
        }
      };
      sock.on('game:invite_updated', onUpdate);
      cleanup = () => sock.off('game:invite_updated', onUpdate);
    })();
    return () => {
      mounted = false;
      cleanup?.();
    };
  }, [invitationId]);

  const handleRespond = async (action: 'ACCEPT' | 'DECLINE' | 'CANCEL') => {
    if (!invitation || submitting) return;
    try {
      setSubmitting(true);
      const res = await gamesApi.respondInvitation(invitation.id, action);
      setInvitation(res.invitation);
      if (action === 'ACCEPT' && (res.session?.id ?? res.invitation.sessionId)) {
        router.replace(
          `/play/lobby/${res.session?.id ?? res.invitation.sessionId}` as never
        );
      } else if (action === 'DECLINE') {
        router.replace(
          `/play/declined?matchId=${encodeURIComponent(res.invitation.matchId)}` as never
        );
      } else if (action === 'CANCEL') {
        router.replace(`/chat/${encodeURIComponent(res.invitation.matchId)}` as never);
      }
    } catch (err) {
      Alert.alert(
        'Action failed',
        err instanceof Error ? err.message : 'Unable to update invitation'
      );
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (loadError || !invitation) {
    return (
      <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
        <View style={styles.card}>
          <Text style={styles.eyebrow}>INVITATION UNAVAILABLE</Text>
          <Text style={styles.title}>Could Not Load Invitation</Text>
          <Text style={styles.waitingText}>
            {loadError ?? 'This invitation may have expired or is no longer available.'}
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={() => void loadInvitation()}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Retry</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.back()}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryBtnText}>Back</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={() =>
                router.replace(
                  invitation?.matchId
                    ? (`/chat/${encodeURIComponent(invitation.matchId)}` as never)
                    : ('/(tabs)' as never)
                )
              }
              style={styles.chatLinkBtn}
            >
              <Text style={styles.chatLinkText}>Return to Chat</Text>
            </Pressable>
          </View>
        </View>
      </View>
    );
  }

  const isInviter = invitation.inviterId === user?.id;
  const isPending = invitation.status === 'PENDING' && remainingSec > 0;

  return (
    <View style={[styles.container, { paddingTop: insets.top + 24 }]}>
      <View style={styles.card}>
        <Text style={styles.eyebrow}>{invitation.mode} GAME INVITATION</Text>
        <Text style={styles.title}>Game {invitation.gameId}</Text>
        <Text style={styles.status}>
          Status: {remainingSec === 0 && invitation.status === 'PENDING' ? 'EXPIRED' : invitation.status}
        </Text>
        {isPending && (
          <Text style={styles.timer}>Expires in {remainingSec}s</Text>
        )}

        {isPending && !isInviter && (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => void handleRespond('ACCEPT')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryBtnText}>Accept & Enter Lobby</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => void handleRespond('DECLINE')}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryBtnText}>Decline</Text>
            </Pressable>
          </View>
        )}

        {isPending && isInviter && (
          <View style={styles.actions}>
            <Text style={styles.waitingText}>Waiting for your match to respond...</Text>
            <Pressable
              accessibilityRole="button"
              disabled={submitting}
              onPress={() => void handleRespond('CANCEL')}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryBtnText}>Cancel Invitation</Text>
            </Pressable>
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.replace(`/chat/${encodeURIComponent(invitation.matchId)}` as never)
          }
          style={styles.chatLinkBtn}
        >
          <Text style={styles.chatLinkText}>Return to Normal Chat</Text>
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvasBase,
    paddingHorizontal: 20,
    justifyContent: 'center',
  },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  card: {
    padding: 22,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 12,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  title: { fontFamily: fonts.extraBold, fontSize: 24, color: colors.textPrimary },
  status: { fontFamily: fonts.bold, fontSize: 15, color: colors.textSecondary },
  timer: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandSecondary },
  waitingText: { fontFamily: fonts.medium, fontSize: 14, color: colors.textSecondary },
  actions: { gap: 10, marginTop: 6 },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryBtnText: { fontFamily: fonts.bold, fontSize: 15, color: '#FFFFFF' },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryBtnText: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  chatLinkBtn: { paddingVertical: 10, alignItems: 'center' },
  chatLinkText: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
});
