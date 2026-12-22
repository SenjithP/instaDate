import * as ImagePicker from 'expo-image-picker';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Image,
  Platform,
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
import { BackArrowIcon } from '../components/aboutMe/AboutMeIcons';
import { useAuth } from '../context/AuthContext';
import {
  inferMimeTypeFromAsset,
  type MediaItemPayload,
  validateLocalMediaAsset,
} from '../schemas/mediaPromptsSchema';
import { authApi } from '../services/authApi';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';
import { readLocalJson, writeLocalJson } from '../utils/localCache';

const MAX_PHOTOS = 4;

export default function ManagePhotosRoute() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const { user, refreshProfile } = useAuth();

  const [photos, setPhotos] = useState<MediaItemPayload[]>(() =>
    [...(user?.media ?? [])]
      .filter((m): m is MediaItemPayload => m.type === 'image')
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .map((m, idx) => ({ ...m, slotIndex: idx as 0 | 1 | 2 | 3 }))
  );
  const [uploading, setUploading] = useState(false);
  const [failedUpload, setFailedUpload] = useState<{
    targetSlot: number;
    targetPublicId?: string;
    uri: string;
    mimeType: string;
    sizeBytes: number;
    fileName: string;
  } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const unsavedUploadedIdsRef = useRef<Set<string>>(new Set());
  const savedSuccessfullyRef = useRef(false);
  const isMountedRef = useRef(true);
  const cleanupCacheKey = user?.id ? `pending_media_cleanup_${user.id}` : null;

  const enqueueAndCleanup = async (ids: string[]) => {
    if (ids.length === 0) return;
    for (const id of ids) {
      unsavedUploadedIdsRef.current.delete(id);
    }
    let merged = [...new Set(ids)];
    if (cleanupCacheKey) {
      const existingPending = (await readLocalJson<string[]>(cleanupCacheKey)) ?? [];
      merged = [...new Set([...existingPending, ...ids])];
      await writeLocalJson(cleanupCacheKey, merged);
    }
    try {
      const res = await datingApi.cleanupAbandonedMedia(merged);
      const failedSet = new Set(res.failedIds ?? []);
      const completedSet = new Set(
        [...(res.deletedIds ?? []), ...(res.protectedIds ?? [])].filter(
          (id) => !failedSet.has(id)
        )
      );
      if (cleanupCacheKey) {
        const latest = (await readLocalJson<string[]>(cleanupCacheKey)) ?? [];
        const remaining = latest.filter((id) => !completedSet.has(id));
        await writeLocalJson(cleanupCacheKey, remaining);
      }
    } catch {
      // Retained in pending_media_cleanup_* for automatic retry on next mount/action.
    }
  };

  const cleanupPublicIds = (ids: string[]) => {
    if (ids.length === 0) return;
    void enqueueAndCleanup(ids);
  };

  useEffect(() => {
    isMountedRef.current = true;
    if (cleanupCacheKey) {
      void readLocalJson<string[]>(cleanupCacheKey).then((pending) => {
        if (!pending || pending.length === 0) return;
        const savedIds = new Set((user?.media ?? []).map((m) => m.publicId));
        const toClean = pending.filter((id) => !savedIds.has(id));
        if (toClean.length > 0) {
          void enqueueAndCleanup(toClean);
        } else {
          void writeLocalJson(cleanupCacheKey, []);
        }
      });
    }
    const unsavedSet = unsavedUploadedIdsRef.current;
    return () => {
      isMountedRef.current = false;
      if (!savedSuccessfullyRef.current && unsavedSet.size > 0) {
        const ids = [...unsavedSet];
        unsavedSet.clear();
        void enqueueAndCleanup(ids);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cleanupCacheKey]);

  const isWide = width >= 600;
  const horizontalPadding = isWide
    ? Math.max(36, Math.round((width - 420) / 2))
    : 22;

  const uploadToSlot = async (params: {
    targetSlot: number;
    targetPublicId?: string;
    uri: string;
    mimeType: string;
    sizeBytes: number;
    fileName: string;
  }) => {
    setUploading(true);
    setErrorMsg(null);
    setFailedUpload(null);
    try {
      const sig = await authApi.requestMediaUploadSignature({
        slotIndex: params.targetSlot,
        mediaType: 'image',
        mimeType: params.mimeType,
        sizeBytes: params.sizeBytes,
      });

      const formData = new FormData();
      if (Platform.OS === 'web') {
        const blob = await (await fetch(params.uri)).blob();
        formData.append('file', blob, params.fileName);
      } else {
        formData.append('file', {
          uri: params.uri,
          type: params.mimeType,
          name: params.fileName,
        } as unknown as Blob);
      }
      formData.append('api_key', sig.apiKey);
      formData.append('timestamp', String(sig.timestamp));
      formData.append('signature', sig.signature);
      formData.append('folder', sig.folder);

      const uploadRes = await fetch(sig.uploadUrl, {
        method: 'POST',
        body: formData,
      });
      if (!uploadRes.ok) {
        throw new Error('Photo upload failed. Please retry.');
      }
      const uploaded = (await uploadRes.json()) as {
        secure_url?: string;
        public_id?: string;
      };
      if (!uploaded.secure_url) {
        throw new Error('Upload did not return a secure photo URL.');
      }

      const newItem: MediaItemPayload = {
        slotIndex: params.targetSlot as 0 | 1 | 2 | 3,
        publicId: uploaded.public_id ?? `${sig.folder}/slot-${params.targetSlot}`,
        url: uploaded.secure_url,
        type: 'image',
        mimeType: params.mimeType as MediaItemPayload['mimeType'],
        sizeBytes: params.sizeBytes,
      };

      if (!isMountedRef.current) {
        void enqueueAndCleanup([newItem.publicId]);
        return;
      }

      unsavedUploadedIdsRef.current.add(newItem.publicId);

      setPhotos((prev) => {
        const next = [...prev];
        const resolvedSlot = params.targetPublicId
          ? next.findIndex((p) => p.publicId === params.targetPublicId)
          : params.targetSlot;
        const idxToReplace =
          resolvedSlot >= 0 && resolvedSlot < next.length ? resolvedSlot : -1;
        if (idxToReplace >= 0) {
          const previous = next[idxToReplace];
          if (previous && unsavedUploadedIdsRef.current.has(previous.publicId)) {
            cleanupPublicIds([previous.publicId]);
          }
          next[idxToReplace] = newItem;
        } else {
          next.push(newItem);
        }
        return next.map((item, idx) => ({
          ...item,
          slotIndex: idx as 0 | 1 | 2 | 3,
        }));
      });
    } catch (err) {
      setFailedUpload(params);
      setErrorMsg(err instanceof Error ? err.message : 'Photo upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const handlePickForSlot = async (targetSlot: number, targetPublicId?: string) => {
    if (uploading || saving || failedUpload) return;
    if (targetSlot >= MAX_PHOTOS) return;
    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!perm.granted) {
      setErrorMsg('Photo library permission is required to upload photos.');
      return;
    }
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      quality: 0.85,
    });
    if (result.canceled || !result.assets?.[0]) return;
    const asset = result.assets[0];
    const mimeType = inferMimeTypeFromAsset(asset.uri, asset.mimeType, 'image');
    const sizeBytes = asset.fileSize ?? 512 * 1024;
    const check = validateLocalMediaAsset({
      mediaType: 'image',
      mimeType,
      sizeBytes,
    });
    if (!check.valid) {
      setErrorMsg(check.message);
      return;
    }
    await uploadToSlot({
      targetSlot,
      targetPublicId,
      uri: asset.uri,
      mimeType,
      sizeBytes,
      fileName: asset.fileName ?? `photo_${targetSlot}.jpg`,
    });
  };

  const handleMove = (index: number, direction: -1 | 1) => {
    if (uploading || saving || failedUpload) return;
    const target = index + direction;
    if (target < 0 || target >= photos.length) return;
    setPhotos((prev) => {
      const next = [...prev];
      const [moved] = next.splice(index, 1);
      if (!moved) return prev;
      next.splice(target, 0, moved);
      return next.map((item, idx) => ({
        ...item,
        slotIndex: idx as 0 | 1 | 2 | 3,
      }));
    });
  };

  const handleDelete = (index: number) => {
    if (uploading || saving || failedUpload) return;
    if (photos.length <= 1) {
      setErrorMsg('At least 1 photo is required on your profile.');
      return;
    }
    const removed = photos[index];
    if (removed && unsavedUploadedIdsRef.current.has(removed.publicId)) {
      cleanupPublicIds([removed.publicId]);
    }
    setPhotos((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((item, idx) => ({ ...item, slotIndex: idx as 0 | 1 | 2 | 3 }))
    );
  };

  const handleCancel = () => {
    cleanupPublicIds([...unsavedUploadedIdsRef.current]);
    router.back();
  };

  const handleSave = async () => {
    if (saving || uploading || failedUpload || photos.length === 0) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const normalized = photos.map((p, idx) => ({
        ...p,
        slotIndex: idx as 0 | 1 | 2 | 3,
      }));
      await datingApi.editProfile({ media: normalized });
      savedSuccessfullyRef.current = true;
      unsavedUploadedIdsRef.current.clear();
      await refreshProfile();
      Alert.alert('Saved', 'Your profile photos have been updated.');
      router.back();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save photo changes.'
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
          testID="manage-photos-back-btn"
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
        <View style={styles.body}>
          <Text style={styles.title} testID="manage-photos-title">
            Manage Photos
          </Text>
          <Text style={styles.subtitle}>
            Keep 1 to 4 photos. Replacing your primary photo may require reverification.
          </Text>

          {photos.map((photo, idx) => (
            <View
              key={`${photo.publicId}-${idx}`}
              style={styles.photoCard}
              testID={`manage-photo-slot-${idx}`}
            >
              <Image source={{ uri: photo.url }} style={styles.thumb} />
              <View style={styles.photoMeta}>
                <Text style={styles.slotLabel}>
                  {idx === 0 ? 'Primary Photo' : `Photo ${idx + 1}`}
                </Text>
                <View style={styles.actionsRow}>
                  <Pressable
                    onPress={() => void handlePickForSlot(idx, photo.publicId)}
                    disabled={uploading || saving || Boolean(failedUpload)}
                    style={styles.actionPill}
                    testID={`manage-photo-replace-${idx}`}
                  >
                    <Text style={styles.actionText}>Replace</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleMove(idx, -1)}
                    disabled={idx === 0 || uploading || saving || Boolean(failedUpload)}
                    style={styles.actionPill}
                    testID={`manage-photo-up-${idx}`}
                  >
                    <Text style={styles.actionText}>Up</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleMove(idx, 1)}
                    disabled={idx === photos.length - 1 || uploading || saving || Boolean(failedUpload)}
                    style={styles.actionPill}
                    testID={`manage-photo-down-${idx}`}
                  >
                    <Text style={styles.actionText}>Down</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => handleDelete(idx)}
                    disabled={photos.length <= 1 || uploading || saving || Boolean(failedUpload)}
                    style={[
                      styles.actionPill,
                      (photos.length <= 1 || Boolean(failedUpload)) && styles.actionPillDisabled,
                    ]}
                    testID={`manage-photo-delete-${idx}`}
                  >
                    <Text style={styles.deleteText}>Delete</Text>
                  </Pressable>
                </View>
              </View>
            </View>
          ))}

          {photos.length < MAX_PHOTOS ? (
            <Pressable
              onPress={() => void handlePickForSlot(photos.length)}
              disabled={uploading || saving}
              style={styles.addBtn}
              testID="manage-photos-add-btn"
            >
              <Text style={styles.addBtnText}>
                {uploading ? 'Uploading photo...' : '+ Add Photo'}
              </Text>
            </Pressable>
          ) : null}

          {errorMsg ? (
            <View style={styles.errorBox} testID="manage-photos-error-box">
              <Text style={styles.errorText}>{errorMsg}</Text>
              {failedUpload ? (
                <View style={styles.retryRow}>
                  <Pressable
                    onPress={() => void uploadToSlot(failedUpload)}
                    testID="manage-photos-retry-upload-btn"
                  >
                    <Text style={styles.retryText}>Retry Upload</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setFailedUpload(null);
                      setErrorMsg(null);
                    }}
                    testID="manage-photos-discard-upload-btn"
                  >
                    <Text style={styles.deleteText}>Discard Failed</Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          ) : null}
        </View>

        <View style={styles.footer}>
          <PrimaryGradientButton
            label="Save Photos"
            onPress={() => void handleSave()}
            isLoading={saving}
            disabled={saving || uploading || Boolean(failedUpload) || photos.length === 0}
            isDisabledStyle={uploading || Boolean(failedUpload) || photos.length === 0}
            testID="manage-photos-save-btn"
          />
          <Pressable
            onPress={handleCancel}
            style={styles.cancelBtn}
            testID="manage-photos-cancel-btn"
          >
            <Text style={styles.cancelText}>Cancel</Text>
          </Pressable>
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
  content: { flexGrow: 1, justifyContent: 'space-between', paddingTop: 10 },
  body: { gap: 12 },
  title: {
    fontFamily: fonts.extraBold,
    fontSize: 26,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  subtitle: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: 8,
  },
  photoCard: {
    flexDirection: 'row',
    backgroundColor: 'rgba(255,255,255,0.92)',
    borderRadius: 16,
    borderWidth: 1,
    borderColor: '#E2C9F9',
    padding: 10,
    gap: 12,
    alignItems: 'center',
  },
  thumb: { width: 64, height: 64, borderRadius: 12, backgroundColor: '#F3E8FF' },
  photoMeta: { flex: 1, gap: 6 },
  slotLabel: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  actionsRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  actionPill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#FAF5FF',
    borderWidth: 1,
    borderColor: '#E9D5FF',
  },
  actionPillDisabled: { opacity: 0.45 },
  actionText: { fontFamily: fonts.semiBold, fontSize: 12, color: colors.brandPrimary },
  deleteText: { fontFamily: fonts.semiBold, fontSize: 12, color: '#B91C1C' },
  addBtn: {
    borderWidth: 1.2,
    borderColor: '#D8B4FE',
    borderStyle: 'dashed',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    backgroundColor: 'rgba(255,255,255,0.75)',
  },
  addBtnText: { fontFamily: fonts.bold, fontSize: 14, color: colors.brandPrimary },
  errorBox: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 12,
    padding: 10,
    gap: 6,
  },
  errorText: { fontFamily: fonts.medium, fontSize: 13, color: '#991B1B' },
  retryRow: { flexDirection: 'row', gap: 16 },
  retryText: { fontFamily: fonts.bold, fontSize: 12, color: colors.brandPrimary },
  footer: { gap: 8, marginTop: 20 },
  cancelBtn: { alignItems: 'center', paddingVertical: 8 },
  cancelText: { fontFamily: fonts.semiBold, fontSize: 14, color: colors.textSecondary },
});
