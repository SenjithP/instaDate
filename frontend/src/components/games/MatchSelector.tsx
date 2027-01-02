import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { datingApi, type MatchItem } from '../../services/datingApi';
import { colors, fonts } from '../../theme/tokens';

interface MatchSelectorProps {
  selectedMatchId: string | null;
  onSelectMatch: (match: MatchItem) => void;
}

export function MatchSelector({
  selectedMatchId,
  onSelectMatch,
}: MatchSelectorProps) {
  const [matches, setMatches] = useState<MatchItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        setLoading(true);
        const res = await datingApi.getMatches();
        if (!active) return;
        const eligible = [...res.activeMatches, ...res.confirmedDates];
        setMatches(eligible);
        setError(null);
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
  }, []);

  if (loading) {
    return (
      <View style={styles.centerBox}>
        <ActivityIndicator size="small" color={colors.brandPrimary} />
      </View>
    );
  }

  if (error) {
    return <Text style={styles.errorText}>{error}</Text>;
  }

  if (matches.length === 0) {
    return (
      <View style={styles.emptyBox}>
        <Text style={styles.emptyText}>
          No active matches available right now. Match with someone first to invite them to play!
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.list}>
      {matches.map((match) => {
        const selected = match.id === selectedMatchId;
        return (
          <Pressable
            key={match.id}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            onPress={() => onSelectMatch(match)}
            style={[styles.row, selected && styles.rowSelected]}
          >
            <View style={styles.info}>
              <Text style={styles.name}>{match.peer.name}</Text>
              <Text style={styles.meta}>
                {match.peer.city ?? 'Active match'}
                {match.peer.isPhotoVerified ? ' • Verified' : ''}
              </Text>
            </View>
            <View style={[styles.radio, selected && styles.radioSelected]} />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  centerBox: { padding: 16, alignItems: 'center' },
  errorText: { color: colors.error, fontFamily: fonts.medium, fontSize: 14 },
  emptyBox: {
    padding: 16,
    borderRadius: 14,
    backgroundColor: '#FBF8FF',
    borderWidth: 1,
    borderColor: colors.borderInput,
  },
  emptyText: {
    color: colors.textSecondary,
    fontFamily: fonts.medium,
    fontSize: 14,
    lineHeight: 20,
  },
  list: { gap: 10 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: colors.borderInput,
  },
  rowSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: '#F7F0FF',
  },
  info: { gap: 2 },
  name: { fontFamily: fonts.bold, fontSize: 15, color: colors.textPrimary },
  meta: { fontFamily: fonts.medium, fontSize: 13, color: colors.textSecondary },
  radio: {
    width: 20,
    height: 20,
    borderRadius: 10,
    borderWidth: 2,
    borderColor: colors.borderInput,
  },
  radioSelected: {
    borderColor: colors.brandPrimary,
    backgroundColor: colors.brandPrimary,
  },
});
