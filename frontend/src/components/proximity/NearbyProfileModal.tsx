import { useRouter } from 'expo-router';
import React, { useState } from 'react';
import {
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { CheckBadgeIcon } from '../MediaPromptsIcons';
import { datingApi } from '../../services/datingApi';
import type { NearbyRadarUser } from '../../services/proximityApi';
import { colors, fonts, radii } from '../../theme/tokens';
import { safeImpact } from '../../utils/safeHaptics';

interface NearbyProfileModalProps {
  visible: boolean;
  person: NearbyRadarUser | null;
  onClose: () => void;
  onSkip: (userId: string) => Promise<void>;
  onInterested: (userId: string) => Promise<void>;
}

export function NearbyProfileModal({
  visible,
  person,
  onClose,
  onSkip,
  onInterested,
}: NearbyProfileModalProps) {
  const router = useRouter();
  const [photoIdx, setPhotoIdx] = useState(0);
  const [busy, setBusy] = useState(false);

  if (!person) return null;

  const photos =
    person.media && person.media.length > 0
      ? person.media.map((m) => m.url)
      : person.primaryPhoto
        ? [person.primaryPhoto]
        : [];
  const currentPhoto = photos[photoIdx % Math.max(1, photos.length)] ?? null;

  const handleAction = async (type: 'SKIP' | 'INTERESTED') => {
    if (busy) return;
    setBusy(true);
    try {
      await safeImpact(type === 'INTERESTED' ? 'medium' : 'light');
      if (type === 'SKIP') {
        await onSkip(person.userId);
      } else {
        await onInterested(person.userId);
      }
      onClose();
    } finally {
      setBusy(false);
    }
  };

  const handleBlock = async () => {
    await datingApi.reportAndBlock({
      targetUserId: person.userId,
      reason: 'Other',
      blockUser: true,
    });
    onClose();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.container}>
        <View style={styles.topBar}>
          <Pressable onPress={onClose} style={styles.closeBtn}>
            <Text style={styles.closeText}>Close</Text>
          </Pressable>
          <View style={styles.vibeTag}>
            <Text style={styles.vibeTagText}>{person.vibe}</Text>
          </View>
          <Pressable
            onPress={() => {
              onClose();
              router.push(
                `/report-block?userId=${encodeURIComponent(person.userId)}&name=${encodeURIComponent(person.name)}` as never
              );
            }}
            onLongPress={() => void handleBlock()}
            style={styles.menuBtn}
          >
            <Text style={styles.menuText}>Report</Text>
          </Pressable>
        </View>

        <ScrollView contentContainerStyle={styles.scrollBody}>
          {/* Photo Carousel */}
          <View style={styles.photoBox}>
            {currentPhoto ? (
              <Image source={{ uri: currentPhoto }} style={styles.photo} />
            ) : (
              <View style={styles.photoPlaceholder}>
                <Text style={styles.photoInitial}>
                  {person.name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            )}

            {photos.length > 1 ? (
              <>
                <View style={styles.dotsRow}>
                  {photos.map((_, idx) => (
                    <View
                      key={idx}
                      style={[
                        styles.dotBar,
                        idx === photoIdx % photos.length && styles.dotBarActive,
                      ]}
                    />
                  ))}
                </View>
                <Pressable
                  style={styles.tapLeft}
                  onPress={() =>
                    setPhotoIdx((i) => (i - 1 + photos.length) % photos.length)
                  }
                />
                <Pressable
                  style={styles.tapRight}
                  onPress={() => setPhotoIdx((i) => (i + 1) % photos.length)}
                />
              </>
            ) : null}

            <View style={styles.activeNowPill}>
              <View style={styles.activeDot} />
              <Text style={styles.activeNowText}>Active now</Text>
            </View>
          </View>

          {/* Identity */}
          <View style={styles.identityCard}>
            <View style={styles.nameRow}>
              <Text style={styles.nameText}>
                {person.name}
                {person.age ? `, ${person.age}` : ''}
              </Text>
              {person.isPhotoVerified ? (
                <CheckBadgeIcon size={20} color="#16A34A" />
              ) : null}
            </View>
            <Text style={styles.distanceText}>
              {person.distanceBand} away · {person.sharedTopicsCount} shared
              topics
            </Text>
          </View>

          {person.about_me ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>About me</Text>
              <Text style={styles.sectionValue}>
                {person.about_me.occupation} · {person.about_me.livesIn}
              </Text>
              <Text style={styles.sectionMeta}>
                {person.about_me.relationshipGoal} · {person.about_me.workout} ·{' '}
                {person.about_me.drinking}
              </Text>
            </View>
          ) : null}

          {person.date_vibes ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>Date vibes</Text>
              <Text style={styles.sectionValue}>
                {person.date_vibes.idealFirstDate} ·{' '}
                {person.date_vibes.bestTimeOfDay} ·{' '}
                {person.date_vibes.budgetVibe}
              </Text>
              <Text style={styles.sectionMeta}>
                {person.date_vibes.perfectFirstDate}
              </Text>
            </View>
          ) : null}

          {person.lets_chat_about ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>Let's chat about</Text>
              <Text style={styles.sectionValue}>
                {person.lets_chat_about.topics.join(' · ')}
              </Text>
              <Text style={styles.sectionMeta}>
                Ask me about: {person.lets_chat_about.askMeAbout}
              </Text>
            </View>
          ) : null}
        </ScrollView>

        <View style={styles.footerActions}>
          <Pressable
            onPress={() => void handleAction('SKIP')}
            disabled={busy}
            style={styles.skipBtn}
          >
            <Text style={styles.skipText}>Skip</Text>
          </Pressable>
          <Pressable
            onPress={() => void handleAction('INTERESTED')}
            disabled={busy}
            style={styles.interestedBtn}
          >
            <Text style={styles.interestedText}>
              {busy ? 'Sending...' : 'Interested'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.canvasBase,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 16,
    paddingBottom: 10,
  },
  closeBtn: { paddingVertical: 6, paddingHorizontal: 8 },
  closeText: { fontFamily: fonts.bold, fontSize: 15, color: colors.textMuted },
  vibeTag: {
    backgroundColor: colors.surfaceSelectedBand,
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  vibeTagText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  menuBtn: { paddingVertical: 6, paddingHorizontal: 8 },
  menuText: { fontFamily: fonts.bold, fontSize: 13, color: '#DC2626' },
  scrollBody: { paddingHorizontal: 18, paddingBottom: 24 },
  photoBox: {
    height: 360,
    borderRadius: radii.card,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSelectedBand,
    marginBottom: 14,
  },
  photo: { width: '100%', height: '100%' },
  photoPlaceholder: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  photoInitial: {
    fontFamily: fonts.extraBold,
    fontSize: 56,
    color: colors.brandPrimary,
  },
  dotsRow: {
    position: 'absolute',
    top: 10,
    left: 12,
    right: 12,
    flexDirection: 'row',
    gap: 6,
  },
  dotBar: {
    flex: 1,
    height: 3,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  dotBarActive: { backgroundColor: '#FFFFFF' },
  tapLeft: {
    position: 'absolute',
    left: 0,
    top: 0,
    bottom: 0,
    width: '40%',
  },
  tapRight: {
    position: 'absolute',
    right: 0,
    top: 0,
    bottom: 0,
    width: '60%',
  },
  activeNowPill: {
    position: 'absolute',
    bottom: 12,
    left: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  activeDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#16A34A',
  },
  activeNowText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#15803D',
  },
  identityCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderDivider,
    marginBottom: 12,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameText: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    color: colors.brandPrimary,
  },
  distanceText: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
    marginTop: 4,
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 15,
    borderWidth: 1,
    borderColor: colors.borderDivider,
    marginBottom: 10,
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textMuted,
    marginBottom: 4,
  },
  sectionValue: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
    marginBottom: 4,
  },
  sectionMeta: {
    fontFamily: fonts.regular,
    fontSize: 13,
    lineHeight: 19,
    color: colors.textSecondary,
  },
  footerActions: {
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 18,
    paddingVertical: 14,
    borderTopWidth: 1,
    borderTopColor: colors.borderDivider,
    backgroundColor: colors.white,
  },
  skipBtn: {
    flex: 1,
    height: 50,
    borderRadius: radii.pill,
    borderWidth: 1.5,
    borderColor: colors.borderChipSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  skipText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.textSecondary,
  },
  interestedBtn: {
    flex: 1.6,
    height: 50,
    borderRadius: radii.pill,
    backgroundColor: colors.brandPrimary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  interestedText: {
    fontFamily: fonts.extraBold,
    fontSize: 15,
    color: colors.white,
  },
});
