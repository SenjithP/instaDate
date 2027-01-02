import { router } from 'expo-router';
import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { GameInvitationRecord } from '../../services/games';
import { colors, fonts } from '../../theme/tokens';

interface GameInvitationCardProps {
  invitation: GameInvitationRecord;
  currentUserId: string;
  onRespond: (invitationId: string, action: 'ACCEPT' | 'DECLINE' | 'CANCEL') => void;
}

export function GameInvitationCard({
  invitation,
  currentUserId,
  onRespond,
}: GameInvitationCardProps) {
  const isInviter = invitation.inviterId === currentUserId;
  const isPending = invitation.status === 'PENDING';

  return (
    <View style={styles.card}>
      <Text style={styles.eyebrow}>PLAY TOGETHER • {invitation.gameId}</Text>
      <Text style={styles.status}>Status: {invitation.status}</Text>

      {isPending && !isInviter && (
        <View style={styles.row}>
          <Pressable
            accessibilityRole="button"
            onPress={() => onRespond(invitation.id, 'ACCEPT')}
            style={styles.acceptBtn}
          >
            <Text style={styles.acceptText}>Accept</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            onPress={() => onRespond(invitation.id, 'DECLINE')}
            style={styles.declineBtn}
          >
            <Text style={styles.declineText}>Decline</Text>
          </Pressable>
        </View>
      )}

      {isPending && isInviter && (
        <Pressable
          accessibilityRole="button"
          onPress={() => onRespond(invitation.id, 'CANCEL')}
          style={styles.declineBtn}
        >
          <Text style={styles.declineText}>Cancel Invite</Text>
        </Pressable>
      )}

      {invitation.status === 'ACCEPTED' && invitation.sessionId && (
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push(`/play/lobby/${invitation.sessionId}` as never)}
          style={styles.acceptBtn}
        >
          <Text style={styles.acceptText}>Open Game Lobby</Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 14,
    marginVertical: 6,
    padding: 14,
    borderRadius: 16,
    backgroundColor: '#F7F0FF',
    borderWidth: 1,
    borderColor: colors.brandPrimary,
    gap: 8,
  },
  eyebrow: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  status: { fontFamily: fonts.bold, fontSize: 14, color: colors.textPrimary },
  row: { flexDirection: 'row', gap: 8 },
  acceptBtn: {
    flex: 1,
    backgroundColor: colors.brandPrimary,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  acceptText: { fontFamily: fonts.bold, fontSize: 13, color: '#FFFFFF' },
  declineBtn: {
    flex: 1,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: colors.borderInput,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  declineText: { fontFamily: fonts.bold, fontSize: 13, color: colors.textPrimary },
});
