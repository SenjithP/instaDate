import { router, useLocalSearchParams } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../../context/AuthContext';
import { useQuestSession } from '../../hooks/useQuestSession';
import { computeScheduledEndAtIso, questsApi } from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function AreaAgreementScreen() {
  const insets = useSafeAreaInsets();
  const { huntId } = useLocalSearchParams<{ huntId?: string }>();
  const { user } = useAuth();
  const { hunt, setHunt, loading, error, refresh, isTerminal } =
    useQuestSession(huntId);

  const [venueName, setVenueName] = useState('');
  const [boundaryDescription, setBoundaryDescription] = useState('');
  const [scheduledWindow, setScheduledWindow] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!hunt) return;
    setVenueName(hunt.areaProposal.venueName);
    setBoundaryDescription(hunt.areaProposal.boundaryDescription);
    setScheduledWindow(hunt.areaProposal.scheduledWindow);

    if (hunt.status === 'CLUE_EDITING' || hunt.status === 'CLUE_REVIEW') {
      router.replace(
        (hunt.myRole === 'TREASURE'
          ? `/quest/clue-editor?huntId=${encodeURIComponent(hunt.id)}`
          : `/quest/hunt-progress?huntId=${encodeURIComponent(hunt.id)}`) as never
      );
    } else if (hunt.status === 'IN_PROGRESS') {
      router.replace(`/quest/hunt-progress?huntId=${encodeURIComponent(hunt.id)}` as never);
    }
  }, [hunt]);

  if (loading && !hunt) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color={colors.brandPrimary} />
      </View>
    );
  }

  if (error || !hunt) {
    return (
      <View style={[styles.container, styles.center, { padding: 20 }]}>
        <Text style={styles.errorText}>{error ?? 'Hunt not found'}</Text>
        <Pressable accessibilityRole="button" onPress={() => void refresh()} style={styles.primaryBtn}>
          <Text style={styles.primaryText}>Retry</Text>
        </Pressable>
      </View>
    );
  }

  if (isTerminal && hunt) {
    return (
      <View style={[styles.container, styles.center, { padding: 20 }]}>
        <Text style={styles.title}>Hunt Ended ({hunt.status})</Text>
        <Pressable
          accessibilityRole="button"
          onPress={() =>
            router.replace(`/chat/${encodeURIComponent(hunt.matchId)}` as never)
          }
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>Return to Chat</Text>
        </Pressable>
      </View>
    );
  }

  const handleWithdraw = async () => {
    try {
      setBusy(true);
      const res = await questsApi.withdrawHunt(hunt.id, 'STOPPED_IN_AREA');
      router.replace(`/chat/${encodeURIComponent(res.hunt.matchId)}` as never);
    } catch (err) {
      Alert.alert('Could not exit', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  const isInvitee = hunt.peerId === user?.id;
  const myApproval = Boolean(user?.id && hunt.areaProposal.approvals?.[user.id]);

  const handleRespond = async (action: 'ACCEPT' | 'DECLINE') => {
    try {
      setBusy(true);
      const res = await questsApi.respondHunt(hunt.id, action);
      setHunt(res.hunt);
      if (action === 'DECLINE') {
        router.replace(`/chat/${encodeURIComponent(hunt.matchId)}` as never);
      }
    } catch (err) {
      Alert.alert('Action failed', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  const handleProposeUpdate = async () => {
    try {
      setBusy(true);
      const scheduledEndAt = computeScheduledEndAtIso(scheduledWindow.trim());
      const res = await questsApi.proposeArea(hunt.id, {
        venueName,
        boundaryDescription,
        scheduledWindow,
        timezoneOffsetMinutes: new Date().getTimezoneOffset(),
        ...(scheduledEndAt ? { scheduledEndAt } : {}),
        expectedRevision: hunt.areaProposal.revision ?? 1,
      });
      setHunt(res.hunt);
    } catch (err) {
      void refresh();
      Alert.alert('Update failed', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  const handleApprove = async () => {
    try {
      setBusy(true);
      const res = await questsApi.approveArea(
        hunt.id,
        true,
        hunt.areaProposal.revision ?? 1
      );
      setHunt(res.hunt);
    } catch (err) {
      void refresh();
      Alert.alert('Approval failed', err instanceof Error ? err.message : 'Try again');
    } finally {
      setBusy(false);
    }
  };

  return (
    <ScrollView
      style={[styles.container, { paddingTop: insets.top + 16 }]}
      contentContainerStyle={styles.content}
    >
      <View style={styles.card}>
        <Text style={styles.eyebrow}>2.022 • AREA AGREEMENT ({hunt.myRole ?? 'PLAYER'})</Text>
        <Text style={styles.title}>Agree on Public Area</Text>
        <Text style={styles.subtitle}>
          Both players must approve the same public venue, boundaries, and time window. Any edit resets approvals.
        </Text>

        {hunt.status === 'INVITED' && isInvitee && (
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleRespond('ACCEPT')}
              style={styles.primaryBtn}
            >
              <Text style={styles.primaryText}>Accept Hunt Invitation</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void handleRespond('DECLINE')}
              style={styles.secondaryBtn}
            >
              <Text style={styles.secondaryText}>Decline Invitation</Text>
            </Pressable>
          </View>
        )}

        <Text style={styles.label}>Public Venue</Text>
        <TextInput value={venueName} onChangeText={setVenueName} style={styles.input} />
        <Text style={styles.label}>Boundaries</Text>
        <TextInput
          value={boundaryDescription}
          onChangeText={setBoundaryDescription}
          style={styles.input}
        />
        <Text style={styles.label}>Time Window</Text>
        <TextInput
          value={scheduledWindow}
          onChangeText={setScheduledWindow}
          style={styles.input}
        />

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleProposeUpdate()}
          style={styles.secondaryBtn}
        >
          <Text style={styles.secondaryText}>Update Proposal (Resets Approvals)</Text>
        </Pressable>

        {hunt.status !== 'INVITED' && (
          <Pressable
            accessibilityRole="button"
            disabled={busy || myApproval}
            onPress={() => void handleApprove()}
            style={styles.primaryBtn}
          >
            <Text style={styles.primaryText}>
              {myApproval ? 'Waiting for Match Approval...' : 'Approve Public Area'}
            </Text>
          </Pressable>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void handleWithdraw()}
          style={[styles.secondaryBtn, { borderColor: colors.error }]}
        >
          <Text style={[styles.secondaryText, { color: colors.error }]}>
            Stop / Withdraw Hunt
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvasBase },
  content: { padding: 20, paddingBottom: 40 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center', gap: 12 },
  card: {
    padding: 20,
    borderRadius: 20,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    gap: 12,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  title: { fontFamily: fonts.extraBold, fontSize: 22, color: colors.textPrimary },
  subtitle: { fontFamily: fonts.regular, fontSize: 14, color: colors.textSecondary },
  label: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  input: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 12,
    padding: 12,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  actions: { gap: 8 },
  errorText: { fontFamily: fonts.bold, color: colors.error },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
  secondaryBtn: {
    paddingVertical: 13,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
    alignItems: 'center',
  },
  secondaryText: { fontFamily: fonts.bold, color: colors.textPrimary, fontSize: 14 },
});
