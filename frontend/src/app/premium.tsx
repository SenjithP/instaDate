import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CrownIcon } from '../components/AppIcons';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { SelectablePillChip } from '../components/aboutMe/SelectablePillChip';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';

const PLANS = [
  { id: '1m' as const, label: '1 month' },
  { id: '3m' as const, label: '3 months' },
  { id: '6m' as const, label: '6 months' },
];

export default function GoPremiumRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [selectedPlan, setSelectedPlan] = useState<'1m' | '3m' | '6m'>('3m');
  const [isPremium, setIsPremium] = useState(false);
  const [isBoosted, setIsBoosted] = useState(false);
  const [loading, setLoading] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  useEffect(() => {
    void datingApi
      .getPremiumStatus()
      .then((res) => {
        setIsPremium(res.isPremium);
        setIsBoosted(res.isBoosted);
      })
      .catch(() => {});
  }, []);

  const handleSubscribe = async () => {
    if (loading) return;
    setLoading(true);
    try {
      await datingApi.subscribePremium(selectedPlan);
      setIsPremium(true);
      Alert.alert('Welcome to Premium!', 'Unlimited likes and Likes list unlocked.');
      router.back();
    } catch (err) {
      Alert.alert(
        'Subscription failed',
        err instanceof Error ? err.message : 'Please try again.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleBoost = async () => {
    try {
      await datingApi.activateBoost();
      setIsBoosted(true);
      Alert.alert('Boost Active!', 'Your profile is boosted for 30 minutes.');
    } catch (err) {
      Alert.alert(
        'Premium Required',
        err instanceof Error ? err.message : 'Subscribe to activate Boost'
      );
    }
  };

  return (
    <LinearGradient colors={colors.canvasGradient} style={styles.root}>
      <MediaPromptsBackground topSparkleOffset={insets.top + 16} />

      <View
        style={[
          styles.topBar,
          { paddingTop: insets.top + 10, paddingHorizontal: horizontalPadding },
        ]}
      >
        <Pressable
          onPress={() => router.back()}
          style={styles.backBtn}
          hitSlop={10}
        >
          <BackArrowIcon size={22} color={colors.brandPrimary} />
        </Pressable>
        <View style={styles.placeholder} />
      </View>

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.content,
          {
            paddingHorizontal: horizontalPadding,
            paddingBottom: Math.max(insets.bottom, 16) + 22,
          },
        ]}
      >
        <View>
          <View style={styles.iconWrap}>
            <CrownIcon size={32} color={colors.brandPrimary} />
          </View>
          <Text style={styles.title}>Go Premium</Text>
          <Text style={styles.subtitle}>
            More chances for instant dates.
          </Text>

          <View style={styles.features}>
            {[
              { title: 'Unlimited likes', sub: 'No daily limit' },
              { title: 'See who liked you', sub: 'Skip the wait' },
              { title: 'Boost Free now', sub: 'Be seen first for 30 min' },
              { title: 'Advanced filters', sub: 'Fine-tune your instant dates' },
            ].map((f) => (
              <View key={f.title} style={styles.featureCard}>
                <Text style={styles.featureTitle}>{f.title}</Text>
                <Text style={styles.featureSub}>{f.sub}</Text>
              </View>
            ))}
          </View>

          <View style={styles.plansRow}>
            {PLANS.map((p) => (
              <SelectablePillChip
                key={p.id}
                label={p.label}
                selected={selectedPlan === p.id}
                onPress={() => setSelectedPlan(p.id)}
                style={styles.planChip}
              />
            ))}
          </View>

          {isPremium && (
            <Pressable
              onPress={() => void handleBoost()}
              style={styles.boostBtn}
            >
              <Text style={styles.boostText}>
                {isBoosted ? 'Boost Active (30 min)' : 'Boost Free now'}
              </Text>
            </Pressable>
          )}
        </View>

        <View style={styles.cta}>
          <PrimaryGradientButton
            label={isPremium ? 'Active Premium' : 'Continue'}
            onPress={() => void handleSubscribe()}
            isLoading={loading}
            disabled={isPremium}
            isDisabledStyle={isPremium}
          />
        </View>
      </ScrollView>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  flex: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  backBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.84)',
    borderWidth: 1,
    borderColor: '#E2C9F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  placeholder: { width: 36, height: 36 },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  iconWrap: {
    alignSelf: 'center',
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#F3E7FE',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 10,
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
  },
  features: {
    marginTop: 20,
    gap: 10,
  },
  featureCard: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    borderRadius: 16,
    borderWidth: 1.2,
    borderColor: '#E2C9F9',
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  featureTitle: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  featureSub: {
    marginTop: 2,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
  },
  plansRow: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  planChip: { flex: 1 },
  boostBtn: {
    marginTop: 16,
    alignSelf: 'center',
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 999,
    backgroundColor: '#F3E7FE',
    borderWidth: 1.2,
    borderColor: colors.brandSecondary,
  },
  boostText: {
    fontFamily: fonts.bold,
    fontSize: 13.5,
    color: colors.brandPrimary,
  },
  cta: { marginTop: 24 },
});
