import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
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
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { datingApi, type DiscoverCard } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

type LikeItem =
  | DiscoverCard
  | {
      id: string;
      blurred: true;
      isPhotoVerified: boolean;
      isFreeNow: boolean;
    };

export function LikesScreen() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [likes, setLikes] = useState<LikeItem[]>([]);
  const [isPremium, setIsPremium] = useState(false);
  const [loading, setLoading] = useState(true);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 20;

  useEffect(() => {
    let active = true;
    void datingApi
      .getLikes()
      .then((res) => {
        if (!active) return;
        setIsPremium(res.isPremium);
        setLikes(res.likes);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const handleLikeBack = async (targetUserId: string) => {
    setLikes((prev) => prev.filter((item) => item.id !== targetUserId));
    const res = await datingApi.swipe(targetUserId, 'LIKE');
    if (res.matched && res.match) {
      router.push(`/plan-date?matchId=${encodeURIComponent(res.match.id)}`);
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
          <Text style={styles.title}>Likes</Text>
          <Text style={styles.subtitle}>People who liked you</Text>

          {loading ? (
            <ActivityIndicator
              size="large"
              color={colors.brandPrimary}
              style={styles.loader}
            />
          ) : likes.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>No likes yet</Text>
              <Text style={styles.emptySub}>
                Turn on Free now in Discover to get seen first!
              </Text>
            </View>
          ) : (
            <View style={styles.grid}>
              {likes.map((item) => {
                if ('blurred' in item && item.blurred) {
                  return (
                    <LinearGradient
                      key={item.id}
                      colors={['#DEC3FC', '#BA8DF4']}
                      style={styles.gridCard}
                    >
                      <View style={styles.blurOverlay}>
                        <Text style={styles.blurText}>Liked you</Text>
                      </View>
                    </LinearGradient>
                  );
                }

                const card = item as DiscoverCard;
                return (
                  <Pressable
                    key={card.id}
                    onPress={() => void handleLikeBack(card.id)}
                    style={styles.gridCard}
                  >
                    {card.media[0] ? (
                      <Image
                        source={{ uri: card.media[0].url }}
                        style={styles.cardImg}
                      />
                    ) : null}
                    <LinearGradient
                      colors={['transparent', 'rgba(26, 7, 51, 0.78)']}
                      style={styles.cardFooter}
                    >
                      <Text style={styles.cardName}>
                        {card.name}
                        {card.age !== null ? `, ${card.age}` : ''}
                      </Text>
                      <Text style={styles.likeBackHint}>Tap to match</Text>
                    </LinearGradient>
                  </Pressable>
                );
              })}
            </View>
          )}
        </View>

        {!isPremium && (
          <View style={styles.ctaContainer}>
            <Text style={styles.ctaTitle}>See everyone who liked you</Text>
            <PrimaryGradientButton
              label="Upgrade to Premium"
              onPress={() => router.push('/premium')}
            />
          </View>
        )}
      </ScrollView>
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
  emptyCard: {
    marginTop: 32,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    padding: 22,
    alignItems: 'center',
  },
  emptyTitle: {
    fontFamily: fonts.bold,
    fontSize: 17,
    color: colors.brandPrimary,
  },
  emptySub: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 12,
  },
  gridCard: {
    width: '48%',
    height: 196,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: '#E2C8FD',
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
  },
  blurOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
  },
  blurText: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
  },
  cardImg: {
    width: '100%',
    height: '100%',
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
    color: 'rgba(255, 255, 255, 0.9)',
  },
  ctaContainer: {
    marginTop: 22,
    gap: 10,
  },
  ctaTitle: {
    fontFamily: fonts.bold,
    fontSize: 14,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
});
