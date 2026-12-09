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
import { datingApi } from '../../services/datingApi';
import type { NearbyRadarUser } from '../../services/proximityApi';
import { colors, fonts, radii } from '../../theme/tokens';
import { safeImpact } from '../../utils/safeHaptics';
import { CheckBadgeIcon } from '../MediaPromptsIcons';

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
  const [busy, setBusy] = useState(false);

  if (!person) return null;

  const photos =
    person.media && person.media.length > 0
      ? [...person.media]
          .sort((a, b) => a.slotIndex - b.slotIndex)
          .map((m) => m.url)
      : person.primaryPhoto
        ? [person.primaryPhoto]
        : [];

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
    try {
      await datingApi.reportAndBlock({
        targetUserId: person.userId,
        reason: 'Other',
        blockUser: true,
      });
    } catch {
      // Non-blocking fallback
    } finally {
      onClose();
    }
  };

  const renderPhotoCard = (url: string, idx: number) => (
    <View key={`photo-${idx}`} style={styles.photoBox}>
      <Image source={{ uri: url }} style={styles.photo} resizeMode="cover" />
    </View>
  );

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
                `/report-block?targetUserId=${encodeURIComponent(person.userId)}&name=${encodeURIComponent(person.name)}` as never
              );
            }}
            onLongPress={() => void handleBlock()}
            style={styles.menuBtn}
          >
            <Text style={styles.menuText}>Report</Text>
          </Pressable>
        </View>

        <ScrollView
          contentContainerStyle={styles.scrollBody}
          showsVerticalScrollIndicator={false}
        >
          {/* Photo 1 (clean, zero overlays on top of photo) */}
          {photos[0] ? (
            renderPhotoCard(photos[0], 0)
          ) : (
            <View style={styles.photoBox}>
              <View style={styles.photoPlaceholder}>
                <Text style={styles.photoInitial}>
                  {person.name.slice(0, 1).toUpperCase()}
                </Text>
              </View>
            </View>
          )}

          {/* Identity & Status Card BELOW Photo 1 */}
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

            <View style={styles.badgesRow}>
              <View style={styles.activeNowPill}>
                <View style={styles.activeDot} />
                <Text style={styles.activeNowText}>Active now</Text>
              </View>
              <View style={styles.metaPill}>
                <Text style={styles.metaPillText}>
                  {person.distanceBand} away
                </Text>
              </View>
              {person.gender ? (
                <View style={styles.metaPill}>
                  <Text style={styles.metaPillText}>{person.gender}</Text>
                </View>
              ) : null}
            </View>

            {person.about_me ? (
              <Text style={styles.subHeadline}>
                {person.about_me.occupation} · {person.about_me.livesIn}
              </Text>
            ) : null}
          </View>

          {/* About me Card */}
          {person.about_me ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>About me</Text>
              <Text style={styles.sectionValue}>
                {person.about_me.relationshipGoal}
              </Text>
              <View style={styles.chipsWrap}>
                {[
                  person.about_me.workout,
                  person.about_me.drinking,
                  person.about_me.smoking,
                  person.about_me.pets,
                  person.about_me.diet,
                  person.about_me.personalityType,
                  ...(person.about_me.languages ?? []),
                ]
                  .filter(Boolean)
                  .map((chip, idx) => (
                    <View key={`am-${idx}`} style={styles.infoChip}>
                      <Text style={styles.infoChipText}>{chip}</Text>
                    </View>
                  ))}
              </View>
            </View>
          ) : null}

          {/* Photo 2 */}
          {photos[1] ? renderPhotoCard(photos[1], 1) : null}

          {/* Date vibes Card */}
          {person.date_vibes ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>Date vibes</Text>
              <Text style={styles.sectionValue}>
                {person.date_vibes.idealFirstDate} ·{' '}
                {person.date_vibes.bestTimeOfDay} ·{' '}
                {person.date_vibes.budgetVibe}
              </Text>
              <View style={styles.chipsWrap}>
                {[
                  person.date_vibes.whoPays,
                  person.date_vibes.meetingPlace,
                  `Ready in ${person.date_vibes.readyWithin}`,
                ].map((chip, idx) => (
                  <View key={`dv-${idx}`} style={styles.infoChip}>
                    <Text style={styles.infoChipText}>{chip}</Text>
                  </View>
                ))}
              </View>
              {person.date_vibes.perfectFirstDate ? (
                <Text style={styles.promptQuote}>
                  “{person.date_vibes.perfectFirstDate}”
                </Text>
              ) : null}
              {person.date_vibes.goToDateSpot ? (
                <Text style={styles.sectionMeta}>
                  Go-to spot: {person.date_vibes.goToDateSpot}
                </Text>
              ) : null}
              {person.date_vibes.winMeOver ? (
                <Text style={styles.sectionMeta}>
                  Win me over: {person.date_vibes.winMeOver}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Photo 3 */}
          {photos[2] ? renderPhotoCard(photos[2], 2) : null}

          {/* Let's chat about Card */}
          {person.lets_chat_about ? (
            <View style={styles.sectionCard}>
              <Text style={styles.sectionLabel}>Let's chat about</Text>
              <View style={styles.chipsWrap}>
                {person.lets_chat_about.topics.map((topic) => (
                  <View key={topic} style={styles.topicChip}>
                    <Text style={styles.topicChipText}>{topic}</Text>
                  </View>
                ))}
              </View>
              <Text style={styles.sectionMeta}>
                {person.lets_chat_about.chatPreference} · Replies{' '}
                {person.lets_chat_about.replySpeed} ·{' '}
                {person.lets_chat_about.humor} humor
              </Text>
              {person.lets_chat_about.askMeAbout ? (
                <Text style={styles.sectionMeta}>
                  Ask me about: {person.lets_chat_about.askMeAbout}
                </Text>
              ) : null}
              {person.lets_chat_about.debateMeOn ? (
                <Text style={styles.sectionMeta}>
                  Debate me on: {person.lets_chat_about.debateMeOn}
                </Text>
              ) : null}
              {person.lets_chat_about.talkForHoursAbout ? (
                <Text style={styles.sectionMeta}>
                  Can talk for hours about:{' '}
                  {person.lets_chat_about.talkForHoursAbout}
                </Text>
              ) : null}
            </View>
          ) : null}

          {/* Photo 4 (and any extra media) */}
          {photos.slice(3).map((url, idx) => renderPhotoCard(url, idx + 3))}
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
  scrollBody: { paddingHorizontal: 18, paddingBottom: 28, gap: 12 },
  photoBox: {
    height: 410,
    borderRadius: radii.card,
    overflow: 'hidden',
    backgroundColor: colors.surfaceSelectedBand,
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
  identityCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderDivider,
    gap: 8,
  },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  nameText: {
    fontFamily: fonts.extraBold,
    fontSize: 24,
    color: colors.brandPrimary,
  },
  badgesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    alignItems: 'center',
  },
  activeNowPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  activeDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: '#16A34A',
  },
  activeNowText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#15803D',
  },
  metaPill: {
    backgroundColor: colors.surfaceSelectedBand,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: radii.pill,
  },
  metaPillText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  subHeadline: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    color: colors.textSecondary,
  },
  sectionCard: {
    backgroundColor: colors.white,
    borderRadius: radii.card,
    padding: 16,
    borderWidth: 1,
    borderColor: colors.borderDivider,
    gap: 8,
  },
  sectionLabel: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.textMuted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  sectionValue: {
    fontFamily: fonts.extraBold,
    fontSize: 16,
    color: colors.brandPrimary,
  },
  chipsWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  infoChip: {
    backgroundColor: colors.cardCompletedBg,
    borderWidth: 1,
    borderColor: colors.borderChipSoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  infoChipText: {
    fontFamily: fonts.semiBold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  topicChip: {
    backgroundColor: colors.surfaceSelectedBand,
    paddingHorizontal: 11,
    paddingVertical: 5,
    borderRadius: radii.pill,
  },
  topicChipText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  promptQuote: {
    fontFamily: fonts.semiBold,
    fontSize: 14,
    lineHeight: 20,
    color: colors.brandPrimary,
    marginTop: 2,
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
