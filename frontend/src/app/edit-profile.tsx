import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import React, { useCallback, useRef, useState } from 'react';
import {
  Alert,
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import {
  ChatBubbleOutlineIcon,
  HeartOutlineIcon,
} from '../components/MediaPromptsIcons';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { UserOutlineIcon } from '../components/ProfileFieldIcons';
import { PromptCard } from '../components/PromptCard';
import { AboutMeFlowModal } from '../components/aboutMe/AboutMeFlowModal';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { DateVibesFlowModal } from '../components/dateVibes/DateVibesFlowModal';
import { LetsChatFlowModal } from '../components/letsChat/LetsChatFlowModal';
import { useAuth } from '../context/AuthContext';
import { ProfilePhotoGrid } from '../components/ProfilePhotoGrid';
import { ProfilePreviewScreen } from '../screens/ProfilePreviewScreen';
import {
  formatAboutMePreview,
  formatDateVibesPreview,
  formatLetsChatAboutPreview,
  type AboutMeDetails,
  type DateVibesDetails,
  type LetsChatAboutDetails,
} from '../schemas/mediaPromptsSchema';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';
import { getMissingGoLiveRequirements } from '../utils/communityRulesFlow';

export default function EditProfileRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, refreshProfile } = useAuth();

  const [draftAboutMe, setAboutMe] = useState<AboutMeDetails | null>(
    () => user?.prompts?.about_me ?? null
  );
  const [draftDateVibes, setDateVibes] = useState<DateVibesDetails | null>(
    () => user?.prompts?.date_vibes ?? null
  );
  const [draftLetsChatAbout, setLetsChatAbout] =
    useState<LetsChatAboutDetails | null>(
      () => user?.prompts?.lets_chat_about ?? null
    );

  const [openFlow, setOpenFlow] = useState<
    'about_me' | 'date_vibes' | 'lets_chat_about' | null
  >(null);
  const [clearedSections, setClearedSections] = useState<{
    about_me?: boolean;
    date_vibes?: boolean;
    lets_chat_about?: boolean;
  }>({});
  const [dirtySections, setDirtySections] = useState<{
    about_me?: boolean;
    date_vibes?: boolean;
    lets_chat_about?: boolean;
  }>({});
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<'edit' | 'view'>('edit');
  const [draggingPhoto, setDraggingPhoto] = useState(false);
  const pagerRef = useRef<React.ComponentRef<typeof ScrollView>>(null);
  const pagerScrollX = useRef(new Animated.Value(0)).current;
  const aboutMeSnapshotRef = useRef<AboutMeDetails | null>(null);
  const dirtyAboutMeFieldsRef = useRef<Set<keyof AboutMeDetails>>(new Set());

  const indicatorTranslateX = pagerScrollX.interpolate({
    inputRange: [0, Math.max(1, width)],
    outputRange: [0, width / 2],
    extrapolate: 'clamp',
  });

  const switchTab = useCallback(
    (tab: 'edit' | 'view') => {
      setActiveTab(tab);
      pagerRef.current?.scrollTo({
        x: tab === 'view' ? width : 0,
        animated: true,
      });
    },
    [width]
  );

  const missingReqs = getMissingGoLiveRequirements(user);
  const hasPhoto = Boolean(user?.media && user.media.length > 0);
  const completedSteps =
    (missingReqs.some((r) => r.key === 'basicDetails') ? 0 : 1) +
    (hasPhoto ? 1 : 0) +
    (missingReqs.some((r) => r.key === 'communityRules') ? 0 : 1) +
    (missingReqs.some((r) => r.key === 'photoVerification') ? 0 : 1) +
    (missingReqs.some((r) => r.key === 'ageAssurance') ? 0 : 1);
  const completionPct = Math.round((completedSteps / 5) * 100);
  const headerName = (user?.displayName ?? 'Profile').split(' ')[0];

  const aboutMe = dirtySections.about_me
    ? draftAboutMe
    : (user?.prompts?.about_me ?? null);
  const dateVibes = dirtySections.date_vibes
    ? draftDateVibes
    : (user?.prompts?.date_vibes ?? null);
  const letsChatAbout = dirtySections.lets_chat_about
    ? draftLetsChatAbout
    : (user?.prompts?.lets_chat_about ?? null);

  useFocusEffect(
    useCallback(() => {
      void refreshProfile();
    }, [refreshProfile])
  );

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleSave = async () => {
    if (saving) return;
    const payload: {
      about_me?: AboutMeDetails | null;
      date_vibes?: DateVibesDetails | null;
      lets_chat_about?: LetsChatAboutDetails | null;
    } = {};

    if (dirtySections.about_me) {
      if (clearedSections.about_me) {
        payload.about_me = null;
      } else {
        const mergedAboutMe: AboutMeDetails = {
          ...(user?.prompts?.about_me ?? {}),
        };
        for (const key of dirtyAboutMeFieldsRef.current) {
          const nextVal = draftAboutMe?.[key];
          if (nextVal === undefined) {
            delete (mergedAboutMe as Record<string, unknown>)[key];
          } else {
            (mergedAboutMe as Record<string, unknown>)[key] = nextVal;
          }
        }
        payload.about_me = mergedAboutMe;
      }
    }
    if (dirtySections.date_vibes) {
      payload.date_vibes = clearedSections.date_vibes ? null : dateVibes;
    }
    if (dirtySections.lets_chat_about) {
      payload.lets_chat_about = clearedSections.lets_chat_about
        ? null
        : letsChatAbout;
    }

    if (Object.keys(payload).length === 0) {
      router.back();
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      await datingApi.editProfile(payload);
      setDirtySections({});
      setClearedSections({});
      dirtyAboutMeFieldsRef.current.clear();
      await refreshProfile();
      Alert.alert('Saved', 'Your profile prompts have been updated.');
      router.back();
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to save profile edits';
      setSaveError(msg);
      Alert.alert('Save failed', msg);
    } finally {
      setSaving(false);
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
        <Text style={styles.headerTitle} numberOfLines={1}>
          {headerName} · <Text style={styles.headerPct}>{completionPct}%</Text>
        </Text>
        <View style={styles.placeholder} />
      </View>

      {/* Edit | View Tab Bar with live sliding indicator */}
      <View style={styles.tabBar} testID="edit-profile-tab-bar">
        <Pressable
          onPress={() => switchTab('edit')}
          style={styles.tabItem}
          testID="edit-profile-tab-edit"
        >
          <Text
            style={[
              styles.tabLabel,
              activeTab === 'edit' && styles.tabLabelActive,
            ]}
          >
            Edit
          </Text>
        </Pressable>
        <Pressable
          onPress={() => switchTab('view')}
          style={styles.tabItem}
          testID="edit-profile-tab-view"
        >
          <Text
            style={[
              styles.tabLabel,
              activeTab === 'view' && styles.tabLabelActive,
            ]}
          >
            View
          </Text>
        </Pressable>
        <Animated.View
          style={[
            styles.tabIndicator,
            {
              width: width / 2,
              transform: [{ translateX: indicatorTranslateX }],
            },
          ]}
        />
      </View>

      <Animated.ScrollView
        ref={pagerRef}
        horizontal
        pagingEnabled
        bounces={false}
        overScrollMode="never"
        directionalLockEnabled
        nestedScrollEnabled
        scrollEnabled={!draggingPhoto}
        decelerationRate="fast"
        scrollEventThrottle={16}
        showsHorizontalScrollIndicator={false}
        onScroll={Animated.event(
          [{ nativeEvent: { contentOffset: { x: pagerScrollX } } }],
          { useNativeDriver: true }
        )}
        onMomentumScrollEnd={(e) => {
          const idx = Math.round(e.nativeEvent.contentOffset.x / width);
          setActiveTab(idx >= 1 ? 'view' : 'edit');
        }}
        style={styles.flex}
        keyboardShouldPersistTaps="handled"
      >
      <View style={{ width, flex: 1 }}>
      <ScrollView
        nestedScrollEnabled
        scrollEnabled={!draggingPhoto}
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
          <Text style={styles.title}>Edit profile</Text>
          <Text style={styles.subtitle}>
            Update your prompts anytime to keep matches fresh.
          </Text>

          <ProfilePhotoGrid
            media={(user?.media ?? []).filter((m) => m.type === 'image') as any}
            containerWidth={width - horizontalPadding * 2}
            onUpdated={refreshProfile}
            onDragStateChange={setDraggingPhoto}
          />

          <View style={styles.stack}>
            <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 4 }}>
              <Pressable
                onPress={() => router.push('/edit-essentials' as never)}
                testID="edit-profile-essentials-btn"
                style={{
                  flex: 1,
                  minWidth: '45%',
                  backgroundColor: 'rgba(255,255,255,0.9)',
                  borderWidth: 1,
                  borderColor: '#E2C9F9',
                  borderRadius: 14,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary }}>
                  Edit Essentials
                </Text>
              </Pressable>
              <Pressable
                onPress={() => router.push('/personal-details' as never)}
                testID="edit-profile-personal-details-btn"
                style={{
                  flex: 1,
                  minWidth: '45%',
                  backgroundColor: 'rgba(255,255,255,0.9)',
                  borderWidth: 1,
                  borderColor: '#E2C9F9',
                  borderRadius: 14,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  alignItems: 'center',
                }}
              >
                <Text style={{ fontFamily: fonts.bold, fontSize: 13, color: colors.brandPrimary }}>
                  Personal Details
                </Text>
              </Pressable>
            </View>

            <PromptCard
              title="About me"
              subtitle="Tell us a bit about yourself."
              answer={formatAboutMePreview(aboutMe)}
              icon={<UserOutlineIcon size={22} color={colors.brandPrimary} />}
              onPress={() => {
                aboutMeSnapshotRef.current = aboutMe ? { ...aboutMe } : null;
                setOpenFlow('about_me');
              }}
            />
            {aboutMe ? (
              <Pressable
                onPress={() => {
                  setAboutMe(null);
                  dirtyAboutMeFieldsRef.current.clear();
                  setClearedSections((prev) => ({ ...prev, about_me: true }));
                  setDirtySections((prev) => ({ ...prev, about_me: true }));
                }}
                testID="edit-profile-clear-about-btn"
                style={{ alignSelf: 'flex-end', paddingHorizontal: 8 }}
              >
                <Text style={{ fontFamily: fonts.semiBold, fontSize: 12, color: '#B91C1C' }}>
                  Clear About me
                </Text>
              </Pressable>
            ) : null}

            <PromptCard
              title="Date vibes"
              subtitle="What's your ideal date like?"
              answer={formatDateVibesPreview(dateVibes)}
              icon={<HeartOutlineIcon size={22} color={colors.brandPrimary} />}
              onPress={() => setOpenFlow('date_vibes')}
            />
            {dateVibes ? (
              <Pressable
                onPress={() => {
                  setDateVibes(null);
                  setClearedSections((prev) => ({ ...prev, date_vibes: true }));
                  setDirtySections((prev) => ({ ...prev, date_vibes: true }));
                }}
                testID="edit-profile-clear-vibes-btn"
                style={{ alignSelf: 'flex-end', paddingHorizontal: 8 }}
              >
                <Text style={{ fontFamily: fonts.semiBold, fontSize: 12, color: '#B91C1C' }}>
                  Clear Date vibes
                </Text>
              </Pressable>
            ) : null}

            <PromptCard
              title="Lets chat about"
              subtitle="What do you love to talk about?"
              answer={formatLetsChatAboutPreview(letsChatAbout)}
              icon={
                <ChatBubbleOutlineIcon size={22} color={colors.brandPrimary} />
              }
              onPress={() => setOpenFlow('lets_chat_about')}
            />
            {letsChatAbout ? (
              <Pressable
                onPress={() => {
                  setLetsChatAbout(null);
                  setClearedSections((prev) => ({ ...prev, lets_chat_about: true }));
                  setDirtySections((prev) => ({ ...prev, lets_chat_about: true }));
                }}
                testID="edit-profile-clear-chat-btn"
                style={{ alignSelf: 'flex-end', paddingHorizontal: 8 }}
              >
                <Text style={{ fontFamily: fonts.semiBold, fontSize: 12, color: '#B91C1C' }}>
                  Clear Let&apos;s chat about
                </Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        <View style={{ gap: 10 }}>
          {saveError ? (
            <View
              testID="edit-profile-error-box"
              style={{
                backgroundColor: '#FEF2F2',
                borderWidth: 1,
                borderColor: '#FECACA',
                borderRadius: 12,
                padding: 10,
                flexDirection: 'row',
                justifyContent: 'space-between',
                alignItems: 'center',
              }}
            >
              <Text style={{ fontFamily: fonts.medium, fontSize: 12, color: '#991B1B', flex: 1 }}>
                {saveError}
              </Text>
              <Pressable onPress={() => void handleSave()} testID="edit-profile-retry-btn">
                <Text style={{ fontFamily: fonts.bold, fontSize: 12, color: '#991B1B' }}>
                  Retry
                </Text>
              </Pressable>
            </View>
          ) : null}
          <PrimaryGradientButton
            label="Save changes"
            onPress={() => void handleSave()}
            isLoading={saving}
          />
          <Pressable
            onPress={() => router.back()}
            testID="edit-profile-cancel-btn"
            style={{ alignItems: 'center', paddingVertical: 8 }}
          >
            <Text style={{ fontFamily: fonts.semiBold, fontSize: 14, color: colors.textSecondary }}>
              Cancel
            </Text>
          </Pressable>
        </View>
      </ScrollView>
      </View>
      <View style={{ width, flex: 1 }} testID="edit-profile-view-pane">
        <ProfilePreviewScreen
          isPostOnboarding
          onLooksGood={() => switchTab('edit')}
        />
      </View>
      </Animated.ScrollView>

      <AboutMeFlowModal
        key={openFlow === 'about_me' ? 'about-open' : 'about-closed'}
        visible={openFlow === 'about_me'}
        initialValue={aboutMe}
        onComplete={(d) => {
          const prev = aboutMeSnapshotRef.current;
          const allKeys = new Set([
            ...Object.keys(prev ?? {}),
            ...Object.keys(d ?? {}),
          ]) as Set<keyof AboutMeDetails>;
          for (const key of allKeys) {
            if (JSON.stringify(d?.[key]) !== JSON.stringify(prev?.[key])) {
              dirtyAboutMeFieldsRef.current.add(key);
            }
          }
          setAboutMe(d);
          setClearedSections((prevCleared) => ({ ...prevCleared, about_me: false }));
          setDirtySections((prevDirty) => ({ ...prevDirty, about_me: true }));
          setOpenFlow(null);
        }}
        onClose={() => setOpenFlow(null)}
      />

      <DateVibesFlowModal
        key={openFlow === 'date_vibes' ? 'date-open' : 'date-closed'}
        visible={openFlow === 'date_vibes'}
        initialValue={dateVibes}
        onComplete={(d) => {
          setDateVibes(d);
          setClearedSections((prev) => ({ ...prev, date_vibes: false }));
          setDirtySections((prev) => ({ ...prev, date_vibes: true }));
          setOpenFlow(null);
        }}
        onClose={() => setOpenFlow(null)}
      />

      <LetsChatFlowModal
        key={openFlow === 'lets_chat_about' ? 'chat-open' : 'chat-closed'}
        visible={openFlow === 'lets_chat_about'}
        initialValue={letsChatAbout}
        onComplete={(d) => {
          setLetsChatAbout(d);
          setClearedSections((prev) => ({ ...prev, lets_chat_about: false }));
          setDirtySections((prev) => ({ ...prev, lets_chat_about: true }));
          setOpenFlow(null);
        }}
        onClose={() => setOpenFlow(null)}
      />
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
  headerTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 17,
    color: colors.textPrimary,
  },
  headerPct: {
    color: colors.brandPrimary,
  },
  tabBar: {
    position: 'relative',
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(124, 58, 237, 0.14)',
    marginBottom: 4,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: 12,
  },
  tabIndicator: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    height: 2.5,
    backgroundColor: colors.brandPrimary,
    borderRadius: 999,
  },
  tabLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.textSecondary,
  },
  tabLabelActive: {
    fontFamily: fonts.bold,
    color: colors.textPrimary,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'space-between',
    paddingTop: 10,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 27,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    marginTop: 5,
    fontFamily: fonts.medium,
    fontSize: 13.5,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 22,
  },
  stack: { gap: 12 },
});
