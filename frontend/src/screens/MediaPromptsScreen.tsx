import { router } from 'expo-router';
import { useAuth } from '../context/AuthContext';
import { requireOptionalNativeModule } from 'expo-modules-core';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeInUp,
  useReducedMotion,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { LavenderToast, type ToastPayload } from '../components/LavenderToast';
import { MediaPromptsBackground } from '../components/MediaPromptsBackground';
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import {
  ChatBubbleOutlineIcon,
  HeartOutlineIcon,
} from '../components/MediaPromptsIcons';
import {
  MediaUploadSlot,
  type MediaSlotState,
} from '../components/MediaUploadSlot';
import { PrimaryGradientButton } from '../components/PrimaryGradientButton';
import { UserOutlineIcon } from '../components/ProfileFieldIcons';
import { PromptCard } from '../components/PromptCard';
import { AboutMeFlowModal } from '../components/aboutMe/AboutMeFlowModal';
import { DateVibesFlowModal } from '../components/dateVibes/DateVibesFlowModal';
import { LetsChatFlowModal } from '../components/letsChat/LetsChatFlowModal';
import {
  PROMPT_CONFIGS,
  formatAboutMePreview,
  formatDateVibesPreview,
  formatLetsChatAboutPreview,
  inferMimeTypeFromAsset,
  mediaPromptsFormSchema,
  validateLocalMediaAsset,
  type AboutMeDetails,
  type DateVibesDetails,
  type LetsChatAboutDetails,
  type MediaItemPayload,
  type MediaType,
  type PromptKey,
  type UserPromptsPayload,
} from '../schemas/mediaPromptsSchema';
import { authApi } from '../services/authApi';
import { uploadFileToCloudinary } from '../services/cloudinaryUpload';
import { colors, fonts } from '../theme/tokens';

interface PendingRetryAsset {
  fileUri: string;
  fileName: string;
  fingerprint: string;
  mediaType: MediaType;
  mimeType: string;
  sizeBytes: number;
}

export interface MediaPromptsScreenProps {
  initialMedia?: MediaItemPayload[];
  initialPrompts?: Partial<UserPromptsPayload>;
  onComplete: (payload: {
    media: MediaItemPayload[];
    prompts?: Partial<UserPromptsPayload>;
  }) => Promise<void> | void;
}

function createInitialSlots(
  initialMedia?: MediaItemPayload[]
): MediaSlotState[] {
  return ([0, 1, 2, 3] as const).map((slotIndex) => {
    const existing = initialMedia?.find((m) => m.slotIndex === slotIndex);
    if (existing) {
      return {
        slotIndex,
        status: 'uploaded',
        mediaType: existing.type,
        progress: 1,
        uploaded: existing,
      };
    }
    return {
      slotIndex,
      status: 'empty',
      progress: 0,
    };
  });
}

function getPromptIcon(key: PromptKey) {
  switch (key) {
    case 'about_me':
      return <UserOutlineIcon size={22} color={colors.brandPrimary} />;
    case 'date_vibes':
      return <HeartOutlineIcon size={22} color={colors.brandPrimary} />;
    case 'lets_chat_about':
      return <ChatBubbleOutlineIcon size={22} color={colors.brandPrimary} />;
  }
}

export function MediaPromptsScreen({
  initialMedia,
  initialPrompts,
  onComplete,
}: MediaPromptsScreenProps) {
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const reducedMotion = useReducedMotion();
  const { saveDraft } = useAuth();

  const [slots, setSlots] = useState<MediaSlotState[]>(() =>
    createInitialSlots(initialMedia)
  );
  const [aboutMe, setAboutMe] = useState<AboutMeDetails | null>(
    () => initialPrompts?.about_me ?? null
  );
  const [dateVibes, setDateVibes] = useState<DateVibesDetails | null>(
    () => initialPrompts?.date_vibes ?? null
  );
  const [letsChatAbout, setLetsChatAbout] =
    useState<LetsChatAboutDetails | null>(
      () => initialPrompts?.lets_chat_about ?? null
    );
  const [isAboutMeOpen, setIsAboutMeOpen] = useState(false);
  const [isDateVibesOpen, setIsDateVibesOpen] = useState(false);
  const [isLetsChatOpen, setIsLetsChatOpen] = useState(false);
  const [actionSlotIndex, setActionSlotIndex] = useState<0 | 1 | 2 | 3 | null>(
    null
  );
  const [sourcePickerSlot, setSourcePickerSlot] = useState<0 | 1 | 2 | 3 | null>(
    null
  );
  const [toast, setToast] = useState<ToastPayload | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  const retryCacheRef = useRef<Map<number, PendingRetryAsset>>(new Map());
  const slotsRef = useRef(slots);
  useEffect(() => {
    slotsRef.current = slots;
  }, [slots]);

  const isCompactHeight = height < 700;
  const isWideScreen = width >= 600;
  const horizontalPadding = isWideScreen
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const uploadedMedia = useMemo(
    () =>
      slots
        .map((s) => s.uploaded)
        .filter((item): item is MediaItemPayload => Boolean(item)),
    [slots]
  );

  const isFormReady = useMemo(
    () =>
      mediaPromptsFormSchema.safeParse({
        media: uploadedMedia,
        prompts: {
          ...(aboutMe ? { about_me: aboutMe } : {}),
          ...(dateVibes ? { date_vibes: dateVibes } : {}),
          ...(letsChatAbout ? { lets_chat_about: letsChatAbout } : {}),
        },
      }).success,
    [aboutMe, dateVibes, letsChatAbout, uploadedMedia]
  );

  const updateSlot = (
    slotIndex: 0 | 1 | 2 | 3,
    updater: (prev: MediaSlotState) => MediaSlotState
  ) => {
    setSlots((prev) =>
      prev.map((item) => (item.slotIndex === slotIndex ? updater(item) : item))
    );
  };

  const uploadAssetToSlot = async (
    slotIndex: 0 | 1 | 2 | 3,
    asset: PendingRetryAsset
  ) => {
    retryCacheRef.current.set(slotIndex, asset);
    setMediaError(null);

    updateSlot(slotIndex, () => ({
      slotIndex,
      status: 'uploading',
      localUri: asset.fileUri,
      fingerprint: asset.fingerprint,
      mediaType: asset.mediaType,
      progress: 0.05,
    }));

    try {
      const signaturePayload = await authApi.requestMediaUploadSignature({
        slotIndex,
        mediaType: asset.mediaType,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
      });

      const uploaded = await uploadFileToCloudinary({
        fileUri: asset.fileUri,
        fileName: asset.fileName,
        mimeType: asset.mimeType,
        signaturePayload,
        onProgress: (ratio) => {
          updateSlot(slotIndex, (prev) =>
            prev.status === 'uploading'
              ? { ...prev, progress: Math.max(0.05, ratio) }
              : prev
          );
        },
      });

      const mediaRecord: MediaItemPayload = {
        slotIndex,
        publicId: uploaded.publicId,
        url: uploaded.url,
        type: asset.mediaType,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
      };

      updateSlot(slotIndex, () => ({
        slotIndex,
        status: 'uploaded',
        localUri: asset.fileUri,
        fingerprint: asset.fingerprint,
        mediaType: asset.mediaType,
        progress: 1,
        uploaded: mediaRecord,
      }));
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Upload failed. Tap Retry to try again.';
      setMediaError(message);
      updateSlot(slotIndex, (prev) => ({
        ...prev,
        status: 'error',
        progress: 0,
        errorMessage: message,
      }));
    }
  };

  useEffect(() => {
    if (Platform.OS !== 'android') return;
    if (!requireOptionalNativeModule('ExponentImagePicker')) return;
    let cancelled = false;
    (async () => {
      try {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
        const pending = await ImagePicker.getPendingResultAsync();
        if (cancelled || !pending) return;
        const recovered = Array.isArray(pending) ? pending[0] : pending;
        if (!recovered || 'canceled' in recovered && recovered.canceled) return;
        const assets = 'assets' in recovered ? recovered.assets : undefined;
        const asset = assets?.[0];
        if (!asset?.uri) return;
        const emptySlot = slotsRef.current.find((s) => s.status === 'empty' || s.status === 'error');
        if (!emptySlot) return;
        const mediaType: MediaType = asset.type === 'video' ? 'video' : 'image';
        const mimeType = inferMimeTypeFromAsset(asset.uri, asset.mimeType, mediaType);
        const sizeBytes = asset.fileSize && asset.fileSize > 0 ? asset.fileSize : 1024 * 500;
        const fileName = asset.fileName ?? `slot-${emptySlot.slotIndex}-${Date.now()}.jpg`;
        await uploadAssetToSlot(emptySlot.slotIndex, {
          fileUri: asset.uri,
          fileName,
          mimeType,
          mediaType,
          sizeBytes,
          fingerprint: asset.assetId ? `asset:${asset.assetId}` : `uri:${asset.uri}`,
        });
      } catch {
        // Ignore pending result recovery failures
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const handlePickMedia = async (
    slotIndex: 0 | 1 | 2 | 3,
    source: 'camera' | 'gallery' = 'gallery'
  ) => {
    setMediaError(null);

    if (Platform.OS !== 'web' && !requireOptionalNativeModule('ExponentImagePicker')) {
      setToast({
        title: 'Rebuild Required for Photo Picker',
        message:
          'ExponentImagePicker is missing from this dev-client binary. Open in Expo Go or run a new dev build.',
        variant: 'info',
      });
      return;
    }

    // Lazy-require expo-image-picker so missing native modules never crash on screen mount
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');

    // Target the tapped slot first, then any remaining empty/error slots (never exceeding 4 total)
    const targetSlots: (0 | 1 | 2 | 3)[] = [
      slotIndex,
      ...slots
        .filter(
          (s) =>
            s.slotIndex !== slotIndex &&
            (s.status === 'empty' || s.status === 'error')
        )
        .map((s) => s.slotIndex),
    ];

    let result: import('expo-image-picker').ImagePickerResult;
    try {
      if (source === 'camera') {
        const camPerm = await ImagePicker.requestCameraPermissionsAsync();
        if (!camPerm.granted) {
          setToast({
            title: 'Camera Access Required',
            message: 'Please allow camera access in settings to take a photo.',
            variant: 'error',
          });
          return;
        }
        result = await ImagePicker.launchCameraAsync({
          mediaTypes: ['images'],
          cameraType: ImagePicker.CameraType.front,
          allowsEditing: false,
          quality: 0.75,
        });
      } else {
        const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
        if (!permission.granted) {
          setToast({
            title: 'Photo Access Required',
            message: 'Please allow photo library access in settings to upload photos.',
            variant: 'error',
          });
          return;
        }

        const selectionLimit = Math.max(1, Math.min(4, targetSlots.length));
        result = await ImagePicker.launchImageLibraryAsync({
          mediaTypes: ['images'],
          allowsMultipleSelection: selectionLimit > 1,
          selectionLimit,
          orderedSelection: true,
          allowsEditing: false,
          quality: 0.75,
        });
      }
    } catch (err) {
      setMediaError(
        err instanceof Error
          ? err.message
          : 'Unable to capture or select photo. Please try again.'
      );
      return;
    }

    if (result.canceled || !result.assets?.length) {
      return;
    }

    const pickedAssets = result.assets.slice(0, targetSlots.length);
    const uploadTasks: Promise<void>[] = [];
    const usedFingerprints = new Set<string>(
      slots
        .filter(
          (s) =>
            !targetSlots.includes(s.slotIndex) &&
            (s.status === 'uploaded' || s.status === 'uploading')
        )
        .flatMap((s) =>
          [s.fingerprint, s.localUri, s.uploaded?.url].filter(
            (v): v is string => Boolean(v)
          )
        )
    );
    let foundDuplicate = false;

    for (let i = 0; i < pickedAssets.length; i += 1) {
      const picked = pickedAssets[i];
      const targetSlot = targetSlots[i];
      if (!picked || targetSlot === undefined) continue;

      const mediaType: MediaType = picked.type === 'video' ? 'video' : 'image';
      const mimeType = inferMimeTypeFromAsset(
        picked.uri,
        picked.mimeType,
        mediaType
      );

      let sizeBytes = picked.fileSize ?? 0;
      if (sizeBytes <= 0 && Platform.OS !== 'web') {
        try {
          // eslint-disable-next-line @typescript-eslint/no-require-imports
          const FileSystem = require('expo-file-system') as typeof import('expo-file-system');
          const info = await FileSystem.getInfoAsync(picked.uri);
          if (info.exists && typeof info.size === 'number' && info.size > 0) {
            sizeBytes = info.size;
          }
        } catch {
          sizeBytes = 0;
        }
      }
      if (sizeBytes <= 0) {
        sizeBytes = 1024 * 500;
      }

      const fileName =
        picked.fileName ??
        `slot-${targetSlot}-${Date.now()}.${mediaType === 'video' ? 'mp4' : 'jpg'}`;
      const fingerprint = picked.assetId
        ? `asset:${picked.assetId}`
        : `meta:${picked.fileName ?? ''}:${sizeBytes}:${picked.width ?? 0}x${picked.height ?? 0}`;

      if (usedFingerprints.has(fingerprint) || usedFingerprints.has(picked.uri)) {
        foundDuplicate = true;
        continue;
      }

      const validation = validateLocalMediaAsset({
        mediaType,
        mimeType,
        sizeBytes,
      });

      if (!validation.valid) {
        setMediaError(validation.message);
        continue;
      }

      usedFingerprints.add(fingerprint);
      usedFingerprints.add(picked.uri);

      uploadTasks.push(
        uploadAssetToSlot(targetSlot, {
          fileUri: picked.uri,
          fileName,
          fingerprint,
          mediaType,
          mimeType,
          sizeBytes,
        })
      );
    }

    if (foundDuplicate) {
      setMediaError('Duplicate photo or video blocked. Please pick unique items.');
    }

    await Promise.all(uploadTasks);
  };

  const handleRetrySlot = (slotIndex: 0 | 1 | 2 | 3) => {
    const cached = retryCacheRef.current.get(slotIndex);
    if (cached) {
      void uploadAssetToSlot(slotIndex, cached);
    } else {
      void handlePickMedia(slotIndex);
    }
  };

  const handleRemoveSlot = (slotIndex: 0 | 1 | 2 | 3) => {
    retryCacheRef.current.delete(slotIndex);
    setMediaError(null);
    updateSlot(slotIndex, () => ({
      slotIndex,
      status: 'empty',
      progress: 0,
    }));
  };

  const handleSetMainSlot = (fromIndex: 0 | 1 | 2 | 3) => {
    if (fromIndex === 0) return;
    setSlots((prev) => {
      const slotZero = prev.find((s) => s.slotIndex === 0);
      const slotTarget = prev.find((s) => s.slotIndex === fromIndex);
      if (!slotZero || !slotTarget) return prev;

      const nextZero: MediaSlotState = {
        ...slotTarget,
        slotIndex: 0,
        ...(slotTarget.uploaded
          ? { uploaded: { ...slotTarget.uploaded, slotIndex: 0 } }
          : {}),
      };
      const nextTarget: MediaSlotState = {
        ...slotZero,
        slotIndex: fromIndex,
        ...(slotZero.uploaded
          ? { uploaded: { ...slotZero.uploaded, slotIndex: fromIndex } }
          : {}),
      };

      return prev.map((item) => {
        if (item.slotIndex === 0) return nextZero;
        if (item.slotIndex === fromIndex) return nextTarget;
        return item;
      });
    });
    setToast({ title: 'Main photo updated', variant: 'success' });
  };

  const handlePressSlot = (slotIndex: 0 | 1 | 2 | 3) => {
    const target = slots.find((s) => s.slotIndex === slotIndex);
    if (target?.status === 'uploaded') {
      setActionSlotIndex(slotIndex);
      return;
    }
    setSourcePickerSlot(slotIndex);
  };

  const handleContinue = async () => {
    if (!isFormReady || isSubmitting) return;
    setIsSubmitting(true);
    setSubmitError(null);

    try {
      const optionalPrompts: Partial<UserPromptsPayload> = {
        ...(aboutMe ? { about_me: aboutMe } : {}),
        ...(dateVibes ? { date_vibes: dateVibes } : {}),
        ...(letsChatAbout ? { lets_chat_about: letsChatAbout } : {}),
      };
      const parsed = mediaPromptsFormSchema.parse({
        media: uploadedMedia,
        ...(Object.keys(optionalPrompts).length > 0
          ? { prompts: optionalPrompts }
          : {}),
      });
      await onComplete(parsed);
      // Clear drafts on successful completion
      await saveDraft('aboutMe', {});
      await saveDraft('dateVibes', {});
      await saveDraft('letsChat', {});
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : 'Unable to save your media & prompts. Please try again.';
      setSubmitError(message);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <LinearGradient
      colors={colors.canvasGradient}
      start={{ x: 0.5, y: 0 }}
      end={{ x: 0.5, y: 1 }}
      style={styles.root}
    >
      <MediaPromptsBackground />
      <LavenderToast toast={toast} onDismiss={() => setToast(null)} />

      <ScrollView
        style={styles.flex}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingTop: insets.top + (isCompactHeight ? 54 : 66),
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
        showsVerticalScrollIndicator={false}
        bounces={false}
      >
        <View>
          {/* Centered Header */}
          <Animated.View
            entering={
              reducedMotion
                ? undefined
                : FadeInDown.duration(380).easing(Easing.out(Easing.cubic))
            }
            style={styles.header}
          >
            <Text
              style={[styles.title, isCompactHeight && styles.titleCompact]}
              maxFontSizeMultiplier={1.2}
            >
              {'Add 1–4 photos\nthat represent you'}
            </Text>
          </Animated.View>

          {/* 4 Flexible Media Slots */}
          <View style={styles.mediaRow}>
            {slots.map((slot, idx) => (
              <Animated.View
                key={slot.slotIndex}
                entering={
                  reducedMotion
                    ? undefined
                    : FadeInUp.delay(80 + idx * 60)
                        .duration(340)
                        .easing(Easing.out(Easing.cubic))
                }
                style={styles.slotCell}
              >
                <MediaUploadSlot
                  slot={slot}
                  onPressSlot={handlePressSlot}
                  onRemove={handleRemoveSlot}
                  onRetry={handleRetrySlot}
                />
              </Animated.View>
            ))}
          </View>

          {mediaError ? (
            <Animated.Text
              entering={reducedMotion ? undefined : FadeInDown.duration(180)}
              style={styles.inlineError}
              accessibilityRole="alert"
            >
              {mediaError}
            </Animated.Text>
          ) : null}

          {/* Prompts Section */}
          <Animated.View
            entering={
              reducedMotion
                ? undefined
                : FadeInUp.delay(260).duration(340).easing(Easing.out(Easing.cubic))
            }
            style={styles.promptsHeader}
          >
            <Text style={styles.promptsTitle} maxFontSizeMultiplier={1.2}>
              Pick your prompts to share your story
            </Text>
            <Text style={styles.promptsSubtitle} maxFontSizeMultiplier={1.2}>
              Prompts let people see who you are, in your own words.
            </Text>
          </Animated.View>

          <View style={styles.promptsStack}>
            {PROMPT_CONFIGS.map((promptConfig, idx) => {
              const answerText =
                promptConfig.key === 'about_me'
                  ? formatAboutMePreview(aboutMe)
                  : promptConfig.key === 'date_vibes'
                    ? formatDateVibesPreview(dateVibes)
                    : formatLetsChatAboutPreview(letsChatAbout);

              return (
                <Animated.View
                  key={promptConfig.key}
                  entering={
                    reducedMotion
                      ? undefined
                      : FadeInUp.delay(320 + idx * 65)
                          .duration(340)
                          .easing(Easing.out(Easing.cubic))
                  }
                >
                  <PromptCard
                    title={promptConfig.title}
                    subtitle={promptConfig.subtitle}
                    answer={answerText}
                    icon={getPromptIcon(promptConfig.key)}
                    onPress={() => {
                      if (promptConfig.key === 'about_me') {
                        setIsAboutMeOpen(true);
                      } else if (promptConfig.key === 'date_vibes') {
                        setIsDateVibesOpen(true);
                      } else {
                        setIsLetsChatOpen(true);
                      }
                    }}
                  />
                </Animated.View>
              );
            })}
          </View>
        </View>

        {/* Primary CTA */}
        <Animated.View
          entering={
            reducedMotion
              ? undefined
              : FadeInUp.delay(460).duration(360).easing(Easing.out(Easing.cubic))
          }
          style={styles.ctaContainer}
        >
          {submitError ? (
            <Text style={styles.submitErrorText} accessibilityRole="alert">
              {submitError}
            </Text>
          ) : null}

          <PrimaryGradientButton
            label="Continue"
            onPress={() => void handleContinue()}
            isLoading={isSubmitting}
            isDisabledStyle={!isFormReady}
            disabled={!isFormReady || isSubmitting}
          />
        </Animated.View>
      </ScrollView>

      <AboutMeFlowModal
        key={isAboutMeOpen ? 'about-me-open' : 'about-me-closed'}
        visible={isAboutMeOpen}
        initialValue={aboutMe}
        onComplete={(details) => {
          setAboutMe(details);
          setIsAboutMeOpen(false);
        }}
        onClose={() => setIsAboutMeOpen(false)}
        onSaveDraft={(draft) => saveDraft('aboutMe', draft)}
      />

      <DateVibesFlowModal
        key={isDateVibesOpen ? 'date-vibes-open' : 'date-vibes-closed'}
        visible={isDateVibesOpen}
        initialValue={dateVibes}
        onComplete={(details) => {
          setDateVibes(details);
          setIsDateVibesOpen(false);
        }}
        onClose={() => setIsDateVibesOpen(false)}
        onSaveDraft={(draft) => saveDraft('dateVibes', draft)}
      />

      <LetsChatFlowModal
        key={isLetsChatOpen ? 'lets-chat-open' : 'lets-chat-closed'}
        visible={isLetsChatOpen}
        initialValue={letsChatAbout}
        onComplete={(details) => {
          setLetsChatAbout(details);
          setIsLetsChatOpen(false);
        }}
        onClose={() => setIsLetsChatOpen(false)}
        onSaveDraft={(draft) => saveDraft('letsChat', draft)}
      />

      {/* Uploaded Photo Action Sheet */}
      <Modal
        visible={actionSlotIndex !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setActionSlotIndex(null)}
      >
        <Pressable
          style={styles.actionBackdrop}
          onPress={() => setActionSlotIndex(null)}
        >
          <Pressable
            style={[
              styles.actionSheet,
              { paddingBottom: Math.max(insets.bottom, 18) + 14 },
            ]}
            onPress={() => undefined}
          >
            <View style={styles.actionHandle} />
            <Text style={styles.actionTitle}>
              Photo {actionSlotIndex !== null ? actionSlotIndex + 1 : ''}
            </Text>

            {actionSlotIndex !== null && actionSlotIndex > 0 && (
              <Pressable
                onPress={() => {
                  const idx = actionSlotIndex;
                  setActionSlotIndex(null);
                  handleSetMainSlot(idx);
                }}
                style={styles.actionOption}
                accessibilityRole="button"
              >
                <Text style={styles.actionOptionText}>Set as Main Photo</Text>
              </Pressable>
            )}

            <Pressable
              onPress={() => {
                const idx = actionSlotIndex;
                setActionSlotIndex(null);
                if (idx !== null) setSourcePickerSlot(idx);
              }}
              style={styles.actionOption}
              accessibilityRole="button"
            >
              <Text style={styles.actionOptionText}>Replace Photo</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                const idx = actionSlotIndex;
                setActionSlotIndex(null);
                if (idx !== null) handleRemoveSlot(idx);
              }}
              style={[styles.actionOption, styles.actionDangerOption]}
              accessibilityRole="button"
            >
              <Text style={styles.actionDangerText}>Remove Photo</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Camera / Gallery Source Picker */}
      <Modal
        visible={sourcePickerSlot !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setSourcePickerSlot(null)}
      >
        <Pressable
          style={styles.actionBackdrop}
          onPress={() => setSourcePickerSlot(null)}
        >
          <Pressable
            style={[
              styles.actionSheet,
              { paddingBottom: Math.max(insets.bottom, 18) + 14 },
            ]}
            onPress={() => undefined}
          >
            <View style={styles.actionHandle} />
            <Text style={styles.actionTitle}>Add Photo</Text>

            <Pressable
              onPress={() => {
                const idx = sourcePickerSlot;
                setSourcePickerSlot(null);
                if (idx !== null) void handlePickMedia(idx, 'camera');
              }}
              style={styles.actionOption}
              accessibilityRole="button"
            >
              <Text style={styles.actionOptionText}>Take Photo</Text>
            </Pressable>

            <Pressable
              onPress={() => {
                const idx = sourcePickerSlot;
                setSourcePickerSlot(null);
                if (idx !== null) void handlePickMedia(idx, 'gallery');
              }}
              style={styles.actionOption}
              accessibilityRole="button"
            >
              <Text style={styles.actionOptionText}>Choose from Gallery</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </LinearGradient>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  flex: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'space-between',
  },
  header: {
    alignItems: 'center',
    marginBottom: 22,
  },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 25,
    lineHeight: 32,
    letterSpacing: -0.5,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  titleCompact: {
    fontSize: 22.5,
    lineHeight: 28,
  },
  mediaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  slotCell: {
    flex: 1,
  },
  inlineError: {
    marginTop: 10,
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.error,
  },
  promptsHeader: {
    alignItems: 'center',
    marginTop: 26,
    marginBottom: 16,
  },
  promptsTitle: {
    fontFamily: fonts.bold,
    fontSize: 18,
    lineHeight: 24,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  promptsSubtitle: {
    marginTop: 4,
    fontFamily: fonts.regular,
    fontSize: 13.5,
    lineHeight: 19,
    color: colors.textSubtitleDark,
    textAlign: 'center',
  },
  promptsStack: {
    gap: 12,
  },
  ctaContainer: {
    width: '100%',
    marginTop: 24,
  },
  submitErrorText: {
    marginBottom: 10,
    textAlign: 'center',
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.error,
  },
  actionBackdrop: {
    flex: 1,
    backgroundColor: colors.backdropModal,
    justifyContent: 'flex-end',
  },
  actionSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 20,
    paddingTop: 12,
    borderTopWidth: 1,
    borderColor: colors.borderSheet,
    gap: 10,
  },
  actionHandle: {
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: colors.borderChipSoft,
    alignSelf: 'center',
    marginBottom: 4,
  },
  actionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
    textAlign: 'center',
    marginBottom: 4,
  },
  actionOption: {
    height: 48,
    borderRadius: 999,
    backgroundColor: colors.surfaceSelectedBand,
    borderWidth: 1,
    borderColor: colors.borderChipSoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  actionOptionText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.brandPrimary,
  },
  actionDangerOption: {
    backgroundColor: colors.toastErrorBg,
    borderColor: colors.error,
  },
  actionDangerText: {
    fontFamily: fonts.semiBold,
    fontSize: 15,
    color: colors.error,
  },
});
