import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { NearbyProfileModal } from '../components/proximity/NearbyProfileModal';
import { ProximityMatchModal } from '../components/proximity/ProximityMatchModal';
import { datingApi, type DiscoverCard } from '../services/datingApi';
import {
  proximityApi,
  type DiscoveryVibe,
  type NearbyRadarUser,
} from '../services/proximityApi';
import { getConnectedSocket } from '../services/socketClient';
import { SkeletonCard } from '../components/ui/SkeletonCard';
import { colors, fonts } from '../theme/tokens';

function toNearbyProfile(card: DiscoverCard): NearbyRadarUser {
  return {
    userId: card.id,
    name: card.name,
    age: card.age,
    gender: card.gender,
    primaryPhoto: card.media[0]?.url ?? null,
    media: card.media,
    isPhotoVerified: card.isPhotoVerified,
    ...(card.vibe ? { vibe: card.vibe as DiscoveryVibe } : {}),
    availabilityWindow: card.availabilityWindow,
    intentions: card.intentions,
    relationshipStructure: card.relationshipStructure,
    distanceBand: card.distanceBand ?? 'Within 3 km',
    approximateAngleDeg: 0,
    sharedTopicsCount: card.sharedTopicsCount ?? 0,
    about_me: card.about_me,
    date_vibes: card.date_vibes,
    lets_chat_about: card.lets_chat_about,
  };
}

export function LikesScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [likes, setLikes] = useState<DiscoverCard[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [lastFailedAction, setLastFailedAction] = useState<{
    card: DiscoverCard;
    action: 'LIKE' | 'PASS';
  } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedCard, setSelectedCard] = useState<DiscoverCard | null>(null);
  const [matchPopup, setMatchPopup] = useState<{
    matchId: string;
    partnerUserId?: string;
    partnerName: string;
    partnerPhotoUrl?: string | null;
    sharedInterests?: string[];
  } | null>(null);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  const loadLikes = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await datingApi.getLikes();
      setLikes(res.likes ?? []);
    } catch (err) {
      setLoadError(
        err instanceof Error && err.message
          ? err.message
          : 'Could not load incoming likes. Please try again.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const t = setTimeout(() => {
      void loadLikes();
    }, 0);
    return () => clearTimeout(t);
  }, [loadLikes]);

  useEffect(() => {
    let active = true;
    let cleanup: (() => void) | undefined;
    void getConnectedSocket().then((sock) => {
      if (!sock || !active) return;
      const onInterestReceived = () => {
        void loadLikes();
      };
      const onInterestWithdrawn = (payload: { fromUserId?: string; interestId?: string }) => {
        setLikes((prev) =>
          prev.filter(
            (item) =>
              item.id !== payload.fromUserId &&
              item.interestId !== payload.interestId
          )
        );
      };
      const onInterestExpired = (payload: { interestId?: string; fromUserId?: string }) => {
        setLikes((prev) =>
          prev.filter(
            (item) =>
              item.id !== payload.fromUserId &&
              item.interestId !== payload.interestId
          )
        );
      };
      const onMatchCreated = (payload: { partnerUserId?: string }) => {
        if (payload.partnerUserId) {
          setLikes((prev) => prev.filter((item) => item.id !== payload.partnerUserId));
        }
      };

      sock.on('interest_received', onInterestReceived);
      sock.on('interest_withdrawn', onInterestWithdrawn);
      sock.on('interest_expired', onInterestExpired);
      sock.on('match_created', onMatchCreated);
      cleanup = () => {
        sock.off('interest_received', onInterestReceived);
        sock.off('interest_withdrawn', onInterestWithdrawn);
        sock.off('interest_expired', onInterestExpired);
        sock.off('match_created', onMatchCreated);
      };
    });
    return () => {
      active = false;
      cleanup?.();
    };
  }, [loadLikes]);

  const handleRespond = async (card: DiscoverCard, action: 'LIKE' | 'PASS') => {
    if (busyId) return;
    setBusyId(card.id);
    setActionError(null);
    setLastFailedAction(null);
    try {
      if (card.interestId) {
        const res = await proximityApi.respondToInterest(
          card.interestId,
          action === 'LIKE' ? 'ACCEPT' : 'SKIP'
        );
        setLikes((prev) => prev.filter((item) => item.id !== card.id));
        setSelectedCard(null);
        if (action === 'LIKE' && res.match) {
          setMatchPopup({
            matchId: res.match.id,
            partnerUserId: card.id,
            partnerName: card.name,
            partnerPhotoUrl: card.media[0]?.url ?? null,
            sharedInterests: res.sharedInterests ?? [],
          });
        }
      } else {
        const res = await datingApi.swipe(card.id, action);
        setLikes((prev) => prev.filter((item) => item.id !== card.id));
        setSelectedCard(null);
        if (action === 'LIKE' && res.matched && res.match) {
          setMatchPopup({
            matchId: res.match.id,
            partnerUserId: card.id,
            partnerName: card.name,
            partnerPhotoUrl: card.media[0]?.url ?? null,
            sharedInterests: res.sharedInterests ?? [],
          });
        }
      }
    } catch (err) {
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: unknown }).code ?? '')
          : '';
      if (
        code === 'INTEREST_EXPIRED' ||
        code === 'INTEREST_ALREADY_HANDLED' ||
        code === 'USER_BLOCKED' ||
        code === 'TARGET_UNAVAILABLE'
      ) {
        setLikes((prev) => prev.filter((item) => item.id !== card.id));
        setSelectedCard(null);
        setActionError('This interest is no longer available.');
      } else {
        setLastFailedAction({ card, action });
        setActionError(
          err instanceof Error && err.message
            ? err.message
            : 'Could not send your response. Please try again.'
        );
      }
      throw err;
    } finally {
      setBusyId(null);
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingTop: insets.top + 20,
            paddingHorizontal: horizontalPadding,
            paddingBottom: 28,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View>
          <Text style={styles.title} testID="likes-screen-title">
            Likes
          </Text>
          <Text style={styles.subtitle}>
            Eligible people within 3 km who liked you
          </Text>

          {actionError ? (
            <View style={styles.errorCard} testID="likes-action-error">
              <Text style={styles.errorText}>{actionError}</Text>
              {lastFailedAction ? (
                <Pressable
                  onPress={() =>
                    void handleRespond(
                      lastFailedAction.card,
                      lastFailedAction.action
                    ).catch(() => {})
                  }
                  style={styles.retryBtn}
                  testID="likes-action-retry"
                >
                  <Text style={styles.retryBtnText}>Retry</Text>
                </Pressable>
              ) : null}
            </View>
          ) : null}

          {loading ? (
            <View style={styles.loader}>
              <SkeletonCard rows={2} />
              <SkeletonCard rows={2} />
              <SkeletonCard rows={2} />
            </View>
          ) : loadError ? (
            <View style={styles.emptyCard} testID="likes-load-error">
              <Text style={styles.emptyTitle}>Connection issue</Text>
              <Text style={styles.emptySub}>{loadError}</Text>
              <Pressable
                onPress={() => void loadLikes()}
                style={styles.primaryActionBtn}
                testID="likes-load-retry"
              >
                <Text style={styles.primaryActionText}>Retry</Text>
              </Pressable>
            </View>
          ) : likes.length === 0 ? (
            <View style={styles.emptyCard} testID="likes-empty-state">
              <Text style={styles.emptyTitle}>No likes yet</Text>
              <Text style={styles.emptySub}>
                Explore nearby or Go Live on Radar to connect with verified people within 3 km.
              </Text>
              <View style={styles.emptyActionsRow}>
                <Pressable
                  onPress={() => router.push('/explore' as never)}
                  style={styles.primaryActionBtn}
                  testID="likes-empty-explore"
                >
                  <Text style={styles.primaryActionText}>Explore</Text>
                </Pressable>
                <Pressable
                  onPress={() => router.push('/go-live/intentions' as never)}
                  style={styles.secondaryActionBtn}
                  testID="likes-empty-go-live"
                >
                  <Text style={styles.secondaryActionText}>Go Live</Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <View style={styles.grid}>
              {likes.map((card) => {
                const isBusy = busyId === card.id;
                return (
                  <View
                    key={card.id}
                    style={styles.gridCard}
                    testID={`like-card-${card.id}`}
                  >
                    <Pressable
                      onPress={() => setSelectedCard(card)}
                      style={styles.cardMediaWrap}
                      testID={`like-card-view-${card.id}`}
                    >
                      {card.media[0] ? (
                        <Image
                          source={{ uri: card.media[0].url }}
                          style={styles.cardImg}
                        />
                      ) : (
                        <View style={[styles.cardImg, styles.avatarFallback]}>
                          <Text style={styles.avatarInitial}>
                            {card.name.slice(0, 1).toUpperCase()}
                          </Text>
                        </View>
                      )}
                      <LinearGradient
                        colors={['transparent', 'rgba(26, 7, 51, 0.82)']}
                        style={styles.cardFooter}
                      >
                        <Text style={styles.cardName}>
                          {card.name}
                          {card.age !== null ? `, ${card.age}` : ''}
                        </Text>
                        <Text style={styles.likeBackHint}>
                          {card.distanceBand ?? 'Within 3 km'} · View profile
                        </Text>
                      </LinearGradient>
                    </Pressable>

                    <View style={styles.cardActionsRow}>
                      <Pressable
                        disabled={isBusy}
                        onPress={() =>
                          void handleRespond(card, 'PASS').catch(() => {})
                        }
                        style={[styles.passBtn, isBusy && styles.btnDisabled]}
                        testID={`like-card-pass-${card.id}`}
                      >
                        <Text style={styles.passBtnText}>Pass</Text>
                      </Pressable>
                      <Pressable
                        disabled={isBusy}
                        onPress={() =>
                          void handleRespond(card, 'LIKE').catch(() => {})
                        }
                        style={[styles.likeBtn, isBusy && styles.btnDisabled]}
                        testID={`like-card-like-${card.id}`}
                      >
                        <Text style={styles.likeBtnText}>Like Back</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })}
            </View>
          )}
        </View>
      </ScrollView>

      <NearbyProfileModal
        visible={Boolean(selectedCard)}
        person={selectedCard ? toNearbyProfile(selectedCard) : null}
        onClose={() => setSelectedCard(null)}
        onSkip={async (userId) => {
          const target = likes.find((item) => item.id === userId) ?? selectedCard;
          if (target) {
            await handleRespond(target, 'PASS');
          }
        }}
        onInterested={async (userId) => {
          const target = likes.find((item) => item.id === userId) ?? selectedCard;
          if (target) {
            await handleRespond(target, 'LIKE');
          }
        }}
        onBlocked={(blockedUserId) => {
          setLikes((prev) => prev.filter((item) => item.id !== blockedUserId));
          setSelectedCard(null);
        }}
      />

      <ProximityMatchModal
        visible={Boolean(matchPopup)}
        matchId={matchPopup?.matchId ?? null}
        partnerName={matchPopup?.partnerName ?? 'Your Match'}
        partnerPhotoUrl={matchPopup?.partnerPhotoUrl ?? null}
        sharedInterests={matchPopup?.sharedInterests ?? []}
        onSendMessage={(id) => {
          const pId = matchPopup?.partnerUserId ?? '';
          const pName = matchPopup?.partnerName ?? 'Match';
          setMatchPopup(null);
          router.push(
            `/chat/${encodeURIComponent(id)}?peerId=${encodeURIComponent(pId)}&peerName=${encodeURIComponent(pName)}` as never
          );
        }}
        onMeetNow={(id) => {
          const name = matchPopup?.partnerName ?? 'Your Match';
          setMatchPopup(null);
          router.push(`/meet-now/${encodeURIComponent(id)}?peerName=${encodeURIComponent(name)}` as never);
        }}
        onClose={() => setMatchPopup(null)}
      />
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 4,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 18,
  },
  loader: { marginTop: 40 },
  errorCard: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 14,
    padding: 12,
    marginBottom: 14,
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontFamily: fonts.semiBold,
    fontSize: 13,
    color: '#B91C1C',
    textAlign: 'center',
  },
  retryBtn: {
    backgroundColor: '#B91C1C',
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 999,
  },
  retryBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  emptyCard: {
    marginTop: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  emptySub: {
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  emptyActionsRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  primaryActionBtn: {
    backgroundColor: colors.brandPrimary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  primaryActionText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
  secondaryActionBtn: {
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 999,
  },
  secondaryActionText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: colors.brandPrimary,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridCard: {
    width: '48%',
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
  },
  cardMediaWrap: {
    width: '100%',
    height: 176,
    backgroundColor: '#E2C8FD',
  },
  cardImg: {
    width: '100%',
    height: '100%',
  },
  avatarFallback: {
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#E2C8FD',
  },
  avatarInitial: {
    fontFamily: fonts.extraBold,
    fontSize: 28,
    color: colors.brandPrimary,
  },
  cardFooter: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    padding: 10,
  },
  cardName: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: '#FFFFFF',
  },
  likeBackHint: {
    fontFamily: fonts.medium,
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.92)',
  },
  cardActionsRow: {
    flexDirection: 'row',
    padding: 8,
    gap: 6,
  },
  passBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: '#F3E8FF',
    alignItems: 'center',
  },
  passBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: colors.brandPrimary,
  },
  likeBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.brandPrimary,
    alignItems: 'center',
  },
  likeBtnText: {
    fontFamily: fonts.bold,
    fontSize: 12,
    color: '#FFFFFF',
  },
  btnDisabled: {
    opacity: 0.55,
  },
});
