import * as ImagePicker from 'expo-image-picker';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import {
  inferMimeTypeFromAsset,
  validateLocalMediaAsset,
  type MediaItemPayload,
} from '../schemas/mediaPromptsSchema';
import { authApi } from '../services/authApi';
import { uploadFileToCloudinary } from '../services/cloudinaryUpload';
import { datingApi } from '../services/datingApi';
import { colors, fonts } from '../theme/tokens';
import { safeImpact } from '../utils/safeHaptics';

const MAX_PHOTOS = 4;
const COLS = 2;
const GAP = 10;

interface ProfilePhotoGridProps {
  media: MediaItemPayload[];
  containerWidth: number;
  onUpdated: () => Promise<void> | void;
  onDragStateChange?: (dragging: boolean) => void;
}

interface DraggableTileProps {
  item: MediaItemPayload;
  index: number;
  tileWidth: number;
  tileHeight: number;
  isBusy: boolean;
  isDragging: boolean;
  isDropTarget: boolean;
  onOpenMenu: (index: number) => void;
  onDragStart: (index: number) => void;
  onHoverChange: (targetIndex: number) => void;
  onDragEnd: (fromIndex: number, targetIndex: number) => void;
  computeTargetIndex: (fromIndex: number, dx: number, dy: number) => number;
  canDrag: () => boolean;
}

function DraggablePhotoTile({
  item,
  index,
  tileWidth,
  tileHeight,
  isBusy,
  isDragging,
  isDropTarget,
  onOpenMenu,
  onDragStart,
  onHoverChange,
  onDragEnd,
  computeTargetIndex,
  canDrag,
}: DraggableTileProps) {
  const tx = useSharedValue(0);
  const ty = useSharedValue(0);
  const scale = useSharedValue(1);
  const lastHoverRef = useRef(index);
  const isPickedUpRef = useRef(false);
  const holdTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const startOriginRef = useRef({ dx: 0, dy: 0 });

  const indexRef = useRef(index);
  indexRef.current = index;
  const computeRef = useRef(computeTargetIndex);
  computeRef.current = computeTargetIndex;
  const boundsRef = useRef({
    minDx: 0,
    maxDx: 0,
    minDy: 0,
    maxDy: 0,
  });
  const col = index % COLS;
  const row = Math.floor(index / COLS);
  boundsRef.current = {
    minDx: -col * (tileWidth + GAP),
    maxDx: (COLS - 1 - col) * (tileWidth + GAP),
    minDy: -row * (tileHeight + GAP),
    maxDy: 1 * (tileHeight + GAP) - row * (tileHeight + GAP),
  };
  const canDragRef = useRef(canDrag);
  canDragRef.current = canDrag;
  const onDragStartRef = useRef(onDragStart);
  onDragStartRef.current = onDragStart;
  const onHoverChangeRef = useRef(onHoverChange);
  onHoverChangeRef.current = onHoverChange;
  const onDragEndRef = useRef(onDragEnd);
  onDragEndRef.current = onDragEnd;

  const clearHoldTimer = () => {
    if (holdTimerRef.current) {
      clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
  };

  useEffect(() => () => clearHoldTimer(), []);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => canDragRef.current(),
        onMoveShouldSetPanResponder: () => isPickedUpRef.current,
        onMoveShouldSetPanResponderCapture: () => isPickedUpRef.current,
        onPanResponderTerminationRequest: () => !isPickedUpRef.current,
        onShouldBlockNativeResponder: () => isPickedUpRef.current,
        onPanResponderGrant: () => {
          isPickedUpRef.current = false;
          startOriginRef.current = { dx: 0, dy: 0 };
          clearHoldTimer();
          // Hold briefly to lift the photo cleanly before dragging
          holdTimerRef.current = setTimeout(() => {
            if (!canDragRef.current()) return;
            isPickedUpRef.current = true;
            lastHoverRef.current = indexRef.current;
            scale.value = withTiming(1.04, { duration: 100 });
            void safeImpact('medium');
            onDragStartRef.current(indexRef.current);
          }, 250);
        },
        onPanResponderMove: (_evt, g) => {
          if (!isPickedUpRef.current) {
            // If user starts scrolling before hold completes, cancel pickup cleanly
            if (Math.abs(g.dx) > 10 || Math.abs(g.dy) > 10) {
              clearHoldTimer();
            }
            return;
          }
          const rawDx = g.dx - startOriginRef.current.dx;
          const rawDy = g.dy - startOriginRef.current.dy;
          const b = boundsRef.current;
          const dx = Math.max(b.minDx, Math.min(b.maxDx, rawDx));
          const dy = Math.max(b.minDy, Math.min(b.maxDy, rawDy));
          tx.value = dx;
          ty.value = dy;
          const nextHover = computeRef.current(indexRef.current, dx, dy);
          if (nextHover !== lastHoverRef.current) {
            lastHoverRef.current = nextHover;
            void safeImpact('light');
            onHoverChangeRef.current(nextHover);
          }
        },
        onPanResponderRelease: (_evt, g) => {
          clearHoldTimer();
          if (!isPickedUpRef.current) return;
          const from = indexRef.current;
          const dx = g.dx - startOriginRef.current.dx;
          const dy = g.dy - startOriginRef.current.dy;
          const target = computeRef.current(from, dx, dy);
          isPickedUpRef.current = false;
          tx.value = 0;
          ty.value = 0;
          scale.value = 1;
          onDragEndRef.current(from, target);
        },
        onPanResponderTerminate: () => {
          clearHoldTimer();
          if (!isPickedUpRef.current) return;
          const from = indexRef.current;
          isPickedUpRef.current = false;
          tx.value = 0;
          ty.value = 0;
          scale.value = 1;
          onDragEndRef.current(from, from);
        },
      }),
    [scale, tx, ty]
  );

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { translateY: ty.value },
      { scale: scale.value },
    ],
  }));

  return (
    <Animated.View
      {...responder.panHandlers}
      style={[
        styles.tile,
        { width: tileWidth, height: tileHeight },
        isDropTarget && styles.dropTarget,
        isDragging && styles.tileDragging,
        animatedStyle,
      ]}
      testID={`profile-photo-tile-${index}`}
    >
      <Image
        source={{ uri: item.url }}
        style={styles.image}
        resizeMode="cover"
        fadeDuration={0}
      />
      {isBusy ? (
        <View style={styles.busyOverlay}>
          <ActivityIndicator color="#FFFFFF" />
        </View>
      ) : (
        <Pressable
          onPress={() => onOpenMenu(index)}
          style={styles.closeBtn}
          hitSlop={10}
          accessibilityRole="button"
          accessibilityLabel={`Replace or delete photo ${index + 1}`}
          testID={`profile-photo-close-${index}`}
        >
          <Text style={styles.closeText}>×</Text>
        </Pressable>
      )}
    </Animated.View>
  );
}

export function ProfilePhotoGrid({
  media,
  containerWidth,
  onUpdated,
  onDragStateChange,
}: ProfilePhotoGridProps) {
  const [photos, setPhotos] = useState<MediaItemPayload[]>(() =>
    [...media]
      .filter((m) => m.type === 'image')
      .sort((a, b) => a.slotIndex - b.slotIndex)
      .slice(0, MAX_PHOTOS)
      .map((m, i) => ({ ...m, slotIndex: i as 0 | 1 | 2 | 3 }))
  );
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [hoverTargetIndex, setHoverTargetIndex] = useState<number | null>(null);
  const [actionSheetIndex, setActionSheetIndex] = useState<number | null>(null);

  const photosRef = useRef(photos);
  photosRef.current = photos;
  const busySlotRef = useRef(busySlot);
  busySlotRef.current = busySlot;
  const pendingSaveRef = useRef(false);

  useEffect(() => {
    if (draggingIndex !== null || pendingSaveRef.current) return;
    setPhotos(
      [...media]
        .filter((m) => m.type === 'image')
        .sort((a, b) => a.slotIndex - b.slotIndex)
        .slice(0, MAX_PHOTOS)
        .map((m, i) => ({ ...m, slotIndex: i as 0 | 1 | 2 | 3 }))
    );
  }, [media, draggingIndex]);

  const tileWidth = Math.max(
    100,
    Math.floor((containerWidth - GAP * (COLS - 1)) / COLS)
  );
  const tileHeight = Math.round(tileWidth * 1.15);

  const computeTargetIndex = (fromIndex: number, dx: number, dy: number): number => {
    const count = photosRef.current.length;
    if (count <= 1) return fromIndex;
    const startCol = fromIndex % COLS;
    const startRow = Math.floor(fromIndex / COLS);
    const colDelta = Math.round(dx / (tileWidth + GAP));
    const rowDelta = Math.round(dy / (tileHeight + GAP));
    const targetCol = Math.max(0, Math.min(COLS - 1, startCol + colDelta));
    const maxRow = Math.floor((count - 1) / COLS);
    const targetRow = Math.max(0, Math.min(maxRow, startRow + rowDelta));
    return Math.min(count - 1, targetRow * COLS + targetCol);
  };

  const persistPhotos = async (nextList: MediaItemPayload[]) => {
    const normalized = nextList.map((p, i) => ({
      ...p,
      slotIndex: i as 0 | 1 | 2 | 3,
    }));
    // Optimistically update instantly in the UI
    pendingSaveRef.current = true;
    photosRef.current = normalized;
    setPhotos(normalized);
    setErrorMsg(null);
    try {
      await datingApi.editProfile({ media: normalized });
      await onUpdated();
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to save photo order.'
      );
      await onUpdated();
    } finally {
      pendingSaveRef.current = false;
    }
  };

  const pickAndUpload = async (targetSlot: number, isReplace: boolean) => {
    setErrorMsg(null);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Photo library permission is required to pick a photo.');
        return;
      }
      const res = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
      });
      if (res.canceled || !res.assets[0]) return;
      const asset = res.assets[0];
      const mimeType = inferMimeTypeFromAsset(
        asset.mimeType ?? '',
        asset.fileName ?? asset.uri,
        'image'
      );
      const sizeBytes = asset.fileSize ?? 0;
      const validation = validateLocalMediaAsset({
        mediaType: 'image',
        mimeType,
        sizeBytes,
      });
      if (!validation.valid) {
        setErrorMsg(validation.message ?? 'Invalid image selected.');
        return;
      }

      setBusySlot(targetSlot);
      const sig = await authApi.requestMediaUploadSignature({
        slotIndex: targetSlot,
        mediaType: 'image',
        mimeType,
        sizeBytes,
      });
      const uploaded = await uploadFileToCloudinary({
        fileUri: asset.uri,
        fileName: asset.fileName ?? `photo-${targetSlot}.jpg`,
        mimeType,
        signaturePayload: sig,
        timeoutMs: 30_000,
      });
      const newItem: MediaItemPayload = {
        slotIndex: targetSlot as 0 | 1 | 2 | 3,
        publicId: uploaded.publicId || `${sig.folder}/slot-${targetSlot}`,
        url: uploaded.url,
        type: 'image',
        mimeType: mimeType as MediaItemPayload['mimeType'],
        sizeBytes,
      };
      const next = isReplace
        ? photosRef.current.map((p, idx) => (idx === targetSlot ? newItem : p))
        : [...photosRef.current, newItem].slice(0, MAX_PHOTOS);
      await persistPhotos(next);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Photo upload failed. Please try again.'
      );
    } finally {
      setBusySlot(null);
    }
  };

  const handleDragStart = (index: number) => {
    setDraggingIndex(index);
    setHoverTargetIndex(index);
    onDragStateChange?.(true);
  };

  const handleDragEnd = (fromIndex: number, targetIndex: number) => {
    setDraggingIndex(null);
    setHoverTargetIndex(null);
    onDragStateChange?.(false);

    const list = photosRef.current;
    if (targetIndex !== fromIndex && targetIndex >= 0 && targetIndex < list.length) {
      const next = [...list];
      const temp = next[fromIndex]!;
      next[fromIndex] = next[targetIndex]!;
      next[targetIndex] = temp;
      void persistPhotos(next);
    }
  };

  const selectedPhoto =
    actionSheetIndex !== null ? photos[actionSheetIndex] ?? null : null;
  const canDeleteSelected = photos.length > 1;
  const slots = Array.from({ length: MAX_PHOTOS }, (_, i) => photos[i] ?? null);

  return (
    <View style={styles.wrapper} testID="profile-photo-grid">
      <Text style={styles.sectionLabel}>My photos</Text>
      <View style={styles.grid}>
        {slots.map((item, idx) => {
          if (!item) {
            return (
              <Pressable
                key={`empty-${idx}`}
                onPress={() => void pickAndUpload(photos.length, false)}
                disabled={busySlot !== null}
                style={[
                  styles.tile,
                  styles.emptyTile,
                  { width: tileWidth, height: tileHeight },
                ]}
                testID={`profile-photo-add-${idx}`}
              >
                {busySlot === idx ? (
                  <ActivityIndicator color={colors.brandPrimary} />
                ) : (
                  <Text style={styles.plusText}>+</Text>
                )}
              </Pressable>
            );
          }

          return (
            <DraggablePhotoTile
              key={`slot-${idx}`}
              item={item}
              index={idx}
              tileWidth={tileWidth}
              tileHeight={tileHeight}
              isBusy={busySlot === idx}
              isDragging={draggingIndex === idx}
              isDropTarget={
                draggingIndex !== null &&
                draggingIndex !== idx &&
                hoverTargetIndex === idx
              }
              onOpenMenu={setActionSheetIndex}
              onDragStart={handleDragStart}
              onHoverChange={setHoverTargetIndex}
              onDragEnd={handleDragEnd}
              computeTargetIndex={computeTargetIndex}
              canDrag={() =>
                busySlotRef.current === null && photosRef.current.length > 1
              }
            />
          );
        })}
      </View>

      <Text style={styles.hint}>Tap × to replace or delete; hold &amp; drag to reorder</Text>

      {errorMsg ? (
        <View style={styles.errorBox}>
          <Text style={styles.errorText}>{errorMsg}</Text>
        </View>
      ) : null}

      {/* In-app styled bottom sheet */}
      <Modal
        visible={actionSheetIndex !== null && selectedPhoto !== null}
        transparent
        animationType="fade"
        onRequestClose={() => setActionSheetIndex(null)}
      >
        <Pressable
          style={styles.sheetBackdrop}
          onPress={() => setActionSheetIndex(null)}
        >
          <Pressable style={styles.sheetCard} onPress={() => {}}>
            <View style={styles.sheetHandle} />
            <View style={styles.sheetHeader}>
              {selectedPhoto ? (
                <Image
                  source={{ uri: selectedPhoto.url }}
                  style={styles.sheetThumb}
                  resizeMode="cover"
                />
              ) : null}
              <View style={styles.sheetHeaderText}>
                <Text style={styles.sheetTitle}>
                  Photo {(actionSheetIndex ?? 0) + 1}
                </Text>
                <Text style={styles.sheetSubtitle}>
                  Replace this photo or remove it from your profile.
                </Text>
              </View>
            </View>

            <Pressable
              onPress={() => {
                const idx = actionSheetIndex;
                setActionSheetIndex(null);
                if (idx !== null) void pickAndUpload(idx, true);
              }}
              style={styles.sheetPrimaryBtn}
              testID="photo-sheet-replace-btn"
            >
              <Text style={styles.sheetPrimaryText}>Replace photo</Text>
            </Pressable>

            {canDeleteSelected ? (
              <Pressable
                onPress={() => {
                  const idx = actionSheetIndex;
                  setActionSheetIndex(null);
                  if (idx !== null) {
                    const next = photosRef.current.filter((_, i) => i !== idx);
                    void persistPhotos(next);
                  }
                }}
                style={styles.sheetDeleteBtn}
                testID="photo-sheet-delete-btn"
              >
                <Text style={styles.sheetDeleteText}>Delete photo</Text>
              </Pressable>
            ) : (
              <Text style={styles.sheetMinNote}>
                At least 1 photo is required on your profile.
              </Text>
            )}

            <Pressable
              onPress={() => setActionSheetIndex(null)}
              style={styles.sheetCancelBtn}
              testID="photo-sheet-cancel-btn"
            >
              <Text style={styles.sheetCancelText}>Cancel</Text>
            </Pressable>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: {
    marginBottom: 16,
  },
  sectionLabel: {
    fontFamily: fonts.semiBold,
    fontSize: 13.5,
    color: colors.textSecondary,
    marginBottom: 10,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GAP,
  },
  tile: {
    borderRadius: 16,
    overflow: 'visible',
    backgroundColor: '#EDE0FC',
    position: 'relative',
  },
  dropTarget: {
    borderWidth: 2.5,
    borderStyle: 'dashed',
    borderColor: colors.brandPrimary,
    opacity: 0.72,
  },
  tileDragging: {
    zIndex: 30,
    elevation: 12,
    opacity: 0.96,
    shadowColor: '#1A0733',
    shadowOpacity: 0.28,
    shadowRadius: 14,
    shadowOffset: { width: 0, height: 8 },
  },
  emptyTile: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: 'rgba(124, 58, 237, 0.35)',
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  plusText: {
    fontFamily: fonts.bold,
    fontSize: 28,
    color: colors.brandPrimary,
  },
  image: {
    width: '100%',
    height: '100%',
    borderRadius: 16,
  },
  busyOverlay: {
    ...StyleSheet.absoluteFill,
    borderRadius: 16,
    backgroundColor: 'rgba(17, 24, 39, 0.45)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeBtn: {
    position: 'absolute',
    top: -6,
    right: -6,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: 'rgba(15, 23, 42, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOpacity: 0.16,
    shadowRadius: 4,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
  },
  closeText: {
    fontSize: 16,
    fontWeight: '700',
    color: '#111827',
    lineHeight: 18,
  },
  hint: {
    marginTop: 8,
    fontFamily: fonts.medium,
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'right',
  },
  errorBox: {
    marginTop: 8,
    backgroundColor: '#FEF2F2',
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#FECACA',
    padding: 10,
  },
  errorText: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: '#991B1B',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(26, 7, 51, 0.45)',
    justifyContent: 'flex-end',
  },
  sheetCard: {
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingTop: 10,
    paddingBottom: 28,
    gap: 10,
    shadowColor: '#1A0733',
    shadowOpacity: 0.18,
    shadowRadius: 18,
    shadowOffset: { width: 0, height: -4 },
    elevation: 16,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 999,
    backgroundColor: '#DDD6FE',
    marginBottom: 8,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    marginBottom: 6,
  },
  sheetThumb: {
    width: 56,
    height: 64,
    borderRadius: 12,
    backgroundColor: '#EDE0FC',
  },
  sheetHeaderText: {
    flex: 1,
    gap: 2,
  },
  sheetTitle: {
    fontFamily: fonts.extraBold,
    fontSize: 18,
    color: colors.textPrimary,
  },
  sheetSubtitle: {
    fontFamily: fonts.medium,
    fontSize: 13,
    color: colors.textSecondary,
    lineHeight: 18,
  },
  sheetPrimaryBtn: {
    backgroundColor: colors.brandPrimary,
    borderRadius: 999,
    paddingVertical: 14,
    alignItems: 'center',
  },
  sheetPrimaryText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: '#FFFFFF',
  },
  sheetDeleteBtn: {
    backgroundColor: '#FEF2F2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 999,
    paddingVertical: 13,
    alignItems: 'center',
  },
  sheetDeleteText: {
    fontFamily: fonts.bold,
    fontSize: 15,
    color: '#DC2626',
  },
  sheetMinNote: {
    fontFamily: fonts.medium,
    fontSize: 12.5,
    color: colors.textSecondary,
    textAlign: 'center',
    paddingVertical: 4,
  },
  sheetCancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
  },
  sheetCancelText: {
    fontFamily: fonts.semiBold,
    fontSize: 14.5,
    color: colors.textSecondary,
  },
});
