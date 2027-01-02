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
import { datingApi, type MatchItem } from '../../services/datingApi';
import {
  computeScheduledEndAtIso,
  questsApi,
  type TreasureHuntRole,
} from '../../services/quests';
import { colors, fonts } from '../../theme/tokens';

export default function TreasureHuntSetupScreen() {
  const insets = useSafeAreaInsets();
  const { matchId: paramMatchId } = useLocalSearchParams<{ matchId?: string }>();
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    paramMatchId ?? ''
  );
  const [role, setRole] = useState<TreasureHuntRole>('EXPLORER');
  const [venueName, setVenueName] = useState('');
  const [boundaryDescription, setBoundaryDescription] = useState('');
  const [scheduledWindow, setScheduledWindow] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        setLoading(true);
        const res = await datingApi.getMatches();
        if (!active) return;
        const all = [...res.activeMatches, ...res.confirmedDates];
        setMatches(all);
        if (!selectedMatchId && all[0]?.id) {
          setSelectedMatchId(all[0].id);
        }
      } catch (err) {
        if (!active) return;
        setError(err instanceof Error ? err.message : 'Unable to load matches');
      } finally {
        if (active) setLoading(false);
      }
    })();
    return () => {
      active = false;
    };
  }, [selectedMatchId]);

  const handleInvite = async () => {
    if (
      !selectedMatchId ||
      !venueName.trim() ||
      !boundaryDescription.trim() ||
      !scheduledWindow.trim() ||
      busy
    ) {
      return;
    }
    try {
      setBusy(true);
      setError(null);
      const scheduledEndAt = computeScheduledEndAtIso(scheduledWindow.trim());
      const res = await questsApi.createHunt({
        matchId: selectedMatchId,
        role,
        venueName: venueName.trim(),
        boundaryDescription: boundaryDescription.trim(),
        scheduledWindow: scheduledWindow.trim(),
        timezoneOffsetMinutes: new Date().getTimezoneOffset(),
        ...(scheduledEndAt ? { scheduledEndAt } : {}),
      });
      router.replace(
        `/quest/area-agreement?huntId=${encodeURIComponent(res.hunt.id)}` as never
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Could not create hunt';
      setError(msg);
      Alert.alert('Setup failed', msg);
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
        <Text style={styles.eyebrow}>2.021 • TREASURE HUNT SETUP</Text>
        <Text style={styles.title}>Start a Treasure Hunt</Text>
        <Text style={styles.subtitle}>
          Choose your role, propose a safe public area, and invite your match.
        </Text>

        {error && <Text style={styles.errorText}>{error}</Text>}

        <Text style={styles.label}>Select Role</Text>
        <View style={styles.row}>
          {(['EXPLORER', 'TREASURE'] as const).map((r) => (
            <Pressable
              key={r}
              accessibilityRole="button"
              onPress={() => setRole(r)}
              style={[styles.chip, role === r && styles.chipActive]}
            >
              <Text style={[styles.chipText, role === r && styles.chipTextActive]}>
                {r === 'EXPLORER' ? 'Explorer (Solves Clues)' : 'Treasure (Creates Clues)'}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Public Venue / Area</Text>
        <TextInput
          value={venueName}
          onChangeText={setVenueName}
          placeholder="Public park, cafe plaza, or museum"
          style={styles.input}
        />

        <Text style={styles.label}>Area Boundaries</Text>
        <TextInput
          value={boundaryDescription}
          onChangeText={setBoundaryDescription}
          placeholder="Well-lit public walkways only"
          style={styles.input}
        />

        <Text style={styles.label}>Time Window</Text>
        <TextInput
          value={scheduledWindow}
          onChangeText={setScheduledWindow}
          placeholder="e.g. Today 4:00 PM - 6:00 PM"
          style={styles.input}
        />

        <Text style={styles.label}>Select Match</Text>
        {loading ? (
          <ActivityIndicator color={colors.brandPrimary} />
        ) : matches.length === 0 ? (
          <Text style={styles.subtitle}>No active matches available yet.</Text>
        ) : (
          <View style={styles.list}>
            {matches.map((m) => (
              <Pressable
                key={m.id}
                accessibilityRole="button"
                onPress={() => setSelectedMatchId(m.id)}
                style={[
                  styles.matchItem,
                  selectedMatchId === m.id && styles.matchItemActive,
                ]}
              >
                <Text style={styles.matchName}>{m.peer.name}</Text>
              </Pressable>
            ))}
          </View>
        )}

        <Pressable
          accessibilityRole="button"
          disabled={
            busy ||
            !selectedMatchId ||
            !venueName.trim() ||
            !boundaryDescription.trim() ||
            !scheduledWindow.trim()
          }
          onPress={() => void handleInvite()}
          style={styles.primaryBtn}
        >
          <Text style={styles.primaryText}>
            {busy ? 'Sending Invite...' : 'Invite Match to Treasure Hunt'}
          </Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.canvasBase },
  content: { padding: 20, paddingBottom: 40 },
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
  row: { flexDirection: 'row', gap: 8, flexWrap: 'wrap' },
  chip: {
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  chipActive: {
    backgroundColor: colors.brandPrimary,
    borderColor: colors.brandPrimary,
  },
  chipText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
  chipTextActive: { color: '#FFFFFF' },
  input: {
    borderWidth: 1,
    borderColor: colors.borderInput,
    borderRadius: 12,
    padding: 12,
    fontFamily: fonts.regular,
    color: colors.textPrimary,
  },
  list: { gap: 8 },
  matchItem: {
    padding: 12,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  matchItemActive: { borderColor: colors.brandPrimary, backgroundColor: '#F3E8FF' },
  matchName: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  errorText: { fontFamily: fonts.bold, color: colors.error, fontSize: 13 },
  primaryBtn: {
    backgroundColor: colors.brandPrimary,
    paddingVertical: 14,
    borderRadius: 12,
    alignItems: 'center',
    marginTop: 6,
  },
  primaryText: { fontFamily: fonts.bold, color: '#FFFFFF', fontSize: 15 },
});
