import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useState } from 'react';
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

export default function EditProfileRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, refreshProfile } = useAuth();

  const [aboutMe, setAboutMe] = useState<AboutMeDetails | null>(
    () => user?.prompts?.about_me ?? null
  );
  const [dateVibes, setDateVibes] = useState<DateVibesDetails | null>(
    () => user?.prompts?.date_vibes ?? null
  );
  const [letsChatAbout, setLetsChatAbout] =
    useState<LetsChatAboutDetails | null>(
      () => user?.prompts?.lets_chat_about ?? null
    );

  const [openFlow, setOpenFlow] = useState<
    'about_me' | 'date_vibes' | 'lets_chat_about' | null
  >(null);
  const [saving, setSaving] = useState(false);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const handleSave = async () => {
    if (saving) return;
    setSaving(true);
    try {
      await datingApi.editProfile({
        ...(aboutMe ? { about_me: aboutMe } : {}),
        ...(dateVibes ? { date_vibes: dateVibes } : {}),
        ...(letsChatAbout ? { lets_chat_about: letsChatAbout } : {}),
      });
      await refreshProfile();
      Alert.alert('Saved', 'Your profile prompts have been updated.');
      router.back();
    } catch (err) {
      Alert.alert(
        'Save failed',
        err instanceof Error ? err.message : 'Unable to save profile edits'
      );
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
          <Text style={styles.title}>Edit profile</Text>
          <Text style={styles.subtitle}>
            Update your prompts anytime to keep matches fresh.
          </Text>

          <View style={styles.stack}>
            <PromptCard
              title="About me"
              subtitle="Tell us a bit about yourself."
              answer={formatAboutMePreview(aboutMe)}
              icon={<UserOutlineIcon size={22} color={colors.brandPrimary} />}
              onPress={() => setOpenFlow('about_me')}
            />
            <PromptCard
              title="Date vibes"
              subtitle="What's your ideal date like?"
              answer={formatDateVibesPreview(dateVibes)}
              icon={<HeartOutlineIcon size={22} color={colors.brandPrimary} />}
              onPress={() => setOpenFlow('date_vibes')}
            />
            <PromptCard
              title="Lets chat about"
              subtitle="What do you love to talk about?"
              answer={formatLetsChatAboutPreview(letsChatAbout)}
              icon={
                <ChatBubbleOutlineIcon size={22} color={colors.brandPrimary} />
              }
              onPress={() => setOpenFlow('lets_chat_about')}
            />
          </View>
        </View>

        <PrimaryGradientButton
          label="Save changes"
          onPress={() => void handleSave()}
          isLoading={saving}
        />
      </ScrollView>

      <AboutMeFlowModal
        key={openFlow === 'about_me' ? 'about-open' : 'about-closed'}
        visible={openFlow === 'about_me'}
        initialValue={aboutMe}
        onComplete={(d) => {
          setAboutMe(d);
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
