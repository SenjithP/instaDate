import { requireOptionalNativeModule } from 'expo-modules-core';
import { LinearGradient } from 'expo-linear-gradient';
import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';
import {
  Image,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Rect } from 'react-native-svg';
import type { VerificationGesture } from '../../services/authApi';
import { colors, fonts } from '../../theme/tokens';
import { CameraPermissionIcon } from './VerificationIcons';
import { useWebMediaPipeVerifier } from './useWebMediaPipeVerifier';

export interface LiveCameraHandle {
  captureSelfie: () => Promise<{
    base64: string;
    previewUri: string;
    gestureConfidence: number;
  } | null>;
}

interface LiveCameraViewfinderProps {
  mode: 'live' | 'verifying' | 'success' | 'error';
  targetGesture: VerificationGesture | null;
  capturedUri: string | null;
  onPoseReadinessChange: (state: {
    isReady: boolean;
    hint: string;
    confidence: number;
  }) => void;
  onAutoCapture: () => void;
}

const HOLD_DURATION_MS = 1500;
const FRAME_WIDTH = 246;
const FRAME_HEIGHT = 316;
const FRAME_RADIUS = 123;

interface NativeCameraModule {
  CameraView: React.ComponentType<{
    ref?: React.Ref<unknown>;
    style?: unknown;
    facing?: 'front' | 'back';
  }>;
  useCameraPermissions: () => [
    { granted: boolean; canAskAgain: boolean } | null,
    () => Promise<{ granted: boolean }>,
  ];
}

function getNativeCameraModule(): NativeCameraModule | null {
  if (Platform.OS === 'web') return null;
  if (!requireOptionalNativeModule('ExpoCamera')) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-camera') as NativeCameraModule;
  } catch {
    return null;
  }
}

function hasNativeImagePickerCamera(): boolean {
  if (Platform.OS === 'web') return false;
  return Boolean(requireOptionalNativeModule('ExponentImagePicker'));
}

export const LiveCameraViewfinder = forwardRef<
  LiveCameraHandle,
  LiveCameraViewfinderProps
>(function LiveCameraViewfinder(
  { mode, targetGesture, capturedUri, onPoseReadinessChange, onAutoCapture },
  ref
) {
  const reducedMotion = useReducedMotion();
  const nativeCameraModule = getNativeCameraModule();
  const useFallbackSystemCamera =
    Platform.OS !== 'web' && !nativeCameraModule && hasNativeImagePickerCamera();

  const nativeCameraRef = useRef<{
    takePictureAsync: (opts: {
      base64?: boolean;
      quality?: number;
    }) => Promise<{ base64?: string; uri: string } | undefined>;
  } | null>(null);

  const [nativePermissionGranted, setNativePermissionGranted] = useState<
    boolean | null
  >(Platform.OS === 'web' || useFallbackSystemCamera ? true : null);

  const webVideoRef = useRef<HTMLVideoElement | null>(null);
  const webStreamRef = useRef<MediaStream | null>(null);
  const [webPermissionDenied, setWebPermissionDenied] = useState(false);
  const [webCameraError, setWebCameraError] = useState<string | null>(null);
  const [webRetryKey, setWebRetryKey] = useState(0);
  const [holdProgress, setHoldProgress] = useState(0);
  const autoCapturedRef = useRef(false);

  const pulseScale = useSharedValue(1);
  const scanY = useSharedValue(0);

  const isWeb = Platform.OS === 'web';
  const isLiveMode = mode === 'live';

  const mediaPipe = useWebMediaPipeVerifier({
    enabled: isWeb && isLiveMode && !webPermissionDenied && !webCameraError,
    videoRef: webVideoRef,
    targetGesture,
  });

  const isPoseReady = isWeb
    ? mediaPipe.isModelReady &&
      mediaPipe.hasSingleFace &&
      mediaPipe.isLightingGood &&
      mediaPipe.hasMatchingGesture
    : useFallbackSystemCamera || Boolean(nativePermissionGranted);

  const requestNativeCamPermission = useCallback(async () => {
    if (!nativeCameraModule) return;
    try {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const expoCam = require('expo-camera') as {
        Camera?: {
          requestCameraPermissionsAsync?: () => Promise<{ granted: boolean }>;
        };
      };
      const res = await expoCam.Camera?.requestCameraPermissionsAsync?.();
      setNativePermissionGranted(Boolean(res?.granted));
    } catch {
      setNativePermissionGranted(false);
    }
  }, [nativeCameraModule]);

  // Sync readiness & hint up to parent
  useEffect(() => {
    if (!isLiveMode) return;
    if (isWeb) {
      onPoseReadinessChange({
        isReady: isPoseReady,
        hint: mediaPipe.statusHint,
        confidence: mediaPipe.gestureConfidence,
      });
    } else if (useFallbackSystemCamera) {
      onPoseReadinessChange({
        isReady: true,
        hint: 'Tap Capture & Verify to take a live selfie',
        confidence: 0.85,
      });
    } else if (nativeCameraModule) {
      onPoseReadinessChange({
        isReady: Boolean(nativePermissionGranted),
        hint: nativePermissionGranted
          ? 'Center your face & hold your pose'
          : 'Camera permission needed',
        confidence: 0.85,
      });
    } else {
      onPoseReadinessChange({
        isReady: false,
        hint: 'Camera module unavailable in this build',
        confidence: 0,
      });
    }
  }, [
    isLiveMode,
    isPoseReady,
    isWeb,
    mediaPipe.gestureConfidence,
    mediaPipe.statusHint,
    nativeCameraModule,
    nativePermissionGranted,
    onPoseReadinessChange,
    useFallbackSystemCamera,
  ]);

  // Web camera stream setup (front-facing only, no gallery)
  useEffect(() => {
    if (!isWeb || !isLiveMode) return;
    let active = true;

    async function startWebCamera() {
      setWebPermissionDenied(false);
      setWebCameraError(null);

      if (
        typeof navigator === 'undefined' ||
        !navigator.mediaDevices?.getUserMedia
      ) {
        if (active) {
          setWebCameraError(
            'Live camera is not supported in this browser. Please use a modern browser with camera access.'
          );
        }
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: 'user',
            width: { ideal: 720 },
            height: { ideal: 960 },
          },
          audio: false,
        });

        if (!active) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        webStreamRef.current = stream;
        if (webVideoRef.current) {
          webVideoRef.current.srcObject = stream;
          await webVideoRef.current.play().catch(() => undefined);
        }
      } catch (err) {
        if (!active) return;
        const name = err instanceof Error ? err.name : '';
        if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
          setWebPermissionDenied(true);
        } else {
          setWebCameraError(
            'Unable to access your front camera. Make sure no other app is using it.'
          );
        }
      }
    }

    void startWebCamera();

    return () => {
      active = false;
      webStreamRef.current?.getTracks().forEach((t) => t.stop());
      webStreamRef.current = null;
    };
  }, [isWeb, isLiveMode, webRetryKey]);

  // Native ExpoCamera permission request
  useEffect(() => {
    if (isWeb || !isLiveMode || !nativeCameraModule) return;
    if (nativePermissionGranted === null) {
      void requestNativeCamPermission();
    }
  }, [
    isLiveMode,
    isWeb,
    nativeCameraModule,
    nativePermissionGranted,
    requestNativeCamPermission,
  ]);

  // 1.5s pose-hold countdown & auto-capture on web when MediaPipe confirms pose
  useEffect(() => {
    if (!isWeb || !isLiveMode || !isPoseReady) {
      setHoldProgress(0);
      autoCapturedRef.current = false;
      return;
    }

    const startedAt = Date.now();
    const interval = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      const ratio = Math.min(1, elapsed / HOLD_DURATION_MS);
      setHoldProgress(ratio);
      if (ratio >= 1 && !autoCapturedRef.current) {
        autoCapturedRef.current = true;
        clearInterval(interval);
        onAutoCapture();
      }
    }, 50);

    return () => clearInterval(interval);
  }, [isLiveMode, isPoseReady, isWeb, onAutoCapture]);

  // Pulsing ring animation
  useEffect(() => {
    if (reducedMotion || !isLiveMode) {
      cancelAnimation(pulseScale);
      pulseScale.set(1);
      return;
    }
    pulseScale.set(
      withRepeat(
        withSequence(
          withTiming(1.03, { duration: 1100, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 1100, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        false
      )
    );
  }, [isLiveMode, pulseScale, reducedMotion]);

  // Scan-line animation while verifying
  useEffect(() => {
    if (reducedMotion || mode !== 'verifying') {
      cancelAnimation(scanY);
      scanY.set(0);
      return;
    }
    scanY.set(0);
    scanY.set(
      withRepeat(
        withSequence(
          withTiming(FRAME_HEIGHT - 16, {
            duration: 1200,
            easing: Easing.inOut(Easing.quad),
          }),
          withTiming(0, {
            duration: 1200,
            easing: Easing.inOut(Easing.quad),
          })
        ),
        -1,
        false
      )
    );
  }, [mode, reducedMotion, scanY]);

  const pulseStyle = useAnimatedStyle(() => ({
    transform: [{ scale: pulseScale.value }],
  }));

  const scanLineStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: scanY.value }],
  }));

  const captureSelfie = useCallback(async () => {
    if (isWeb) {
      const video = webVideoRef.current;
      if (!video || video.readyState < 2) return null;
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 640;
      canvas.height = video.videoHeight || 853;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

      const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
      const base64 = dataUrl.split(',')[1] ?? '';
      return {
        base64,
        previewUri: dataUrl,
        gestureConfidence: mediaPipe.gestureConfidence || 0.85,
      };
    }

    if (nativeCameraModule && nativeCameraRef.current) {
      const photo = await nativeCameraRef.current.takePictureAsync({
        base64: true,
        quality: 0.85,
      });
      if (!photo?.base64) return null;
      return {
        base64: photo.base64,
        previewUri: photo.uri,
        gestureConfidence: 0.85,
      };
    }

    // Camera-only fallback via expo-image-picker.launchCameraAsync (NO gallery access)
    if (useFallbackSystemCamera) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const ImagePicker = require('expo-image-picker') as typeof import('expo-image-picker');
      const camPerm = await ImagePicker.requestCameraPermissionsAsync();
      if (!camPerm.granted) {
        setNativePermissionGranted(false);
        return null;
      }
      const res = await ImagePicker.launchCameraAsync({
        cameraType: ImagePicker.CameraType.front,
        mediaTypes: ['images'],
        allowsEditing: false,
        base64: true,
        quality: 0.75,
      });
      if (res.canceled || !res.assets?.[0]?.base64) {
        return null;
      }
      return {
        base64: res.assets[0].base64,
        previewUri: res.assets[0].uri,
        gestureConfidence: 0.85,
      };
    }

    return null;
  }, [
    isWeb,
    mediaPipe.gestureConfidence,
    nativeCameraModule,
    useFallbackSystemCamera,
  ]);

  useImperativeHandle(ref, () => ({ captureSelfie }), [captureSelfie]);

  const permissionBlocked = isWeb
    ? webPermissionDenied || Boolean(webCameraError)
    : nativePermissionGranted === false ||
      (!nativeCameraModule && !useFallbackSystemCamera);

  const perimeter =
    2 * (FRAME_WIDTH + FRAME_HEIGHT - 2 * FRAME_RADIUS) +
    2 * Math.PI * FRAME_RADIUS;
  const strokeDashoffset = perimeter * (1 - holdProgress);

  const NativeCameraView = nativeCameraModule?.CameraView;

  return (
    <View style={styles.wrapper}>
      <Animated.View
        style={[
          styles.pulseRing,
          isPoseReady && isLiveMode && styles.pulseRingReady,
          pulseStyle,
        ]}
      />

      <View
        style={[
          styles.ovalFrame,
          isPoseReady && isLiveMode && styles.ovalFrameReady,
        ]}
      >
        {permissionBlocked ? (
          <View style={styles.permissionBox}>
            <View style={styles.permissionIconBadge}>
              <CameraPermissionIcon size={30} color={colors.brandSecondary} />
            </View>
            <Text style={styles.permissionTitle} maxFontSizeMultiplier={1.2}>
              Camera access needed
            </Text>
            <Text style={styles.permissionBody} maxFontSizeMultiplier={1.2}>
              {webCameraError ??
                'Please enable front camera permission in your browser or device settings to verify your photo.'}
            </Text>
            <Pressable
              onPress={() => {
                if (isWeb) {
                  setWebRetryKey((k) => k + 1);
                } else {
                  void requestNativeCamPermission();
                }
              }}
              style={styles.retryPermButton}
              accessibilityRole="button"
            >
              <Text style={styles.retryPermText}>Allow Camera</Text>
            </Pressable>
          </View>
        ) : !isLiveMode && capturedUri ? (
          <Image
            source={{ uri: capturedUri }}
            style={styles.previewImage}
            resizeMode="cover"
          />
        ) : isWeb ? (
          <video
            ref={(el) => {
              webVideoRef.current = el;
              if (el && webStreamRef.current && el.srcObject !== webStreamRef.current) {
                el.srcObject = webStreamRef.current;
                void el.play().catch(() => undefined);
              }
            }}
            autoPlay
            playsInline
            muted
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              transform: 'scaleX(-1)',
            }}
          />
        ) : NativeCameraView ? (
          <NativeCameraView
            ref={nativeCameraRef}
            style={styles.nativeCamera}
            facing="front"
          />
        ) : (
          <View style={styles.permissionBox}>
            <View style={styles.permissionIconBadge}>
              <CameraPermissionIcon size={30} color={colors.brandSecondary} />
            </View>
            <Text style={styles.permissionTitle} maxFontSizeMultiplier={1.2}>
              Front Camera Ready
            </Text>
            <Text style={styles.permissionBody} maxFontSizeMultiplier={1.2}>
              Tap Capture &amp; Verify below to open your front camera and strike
              the pose.
            </Text>
          </View>
        )}

        {/* Verifying scan-line overlay */}
        {mode === 'verifying' && (
          <View style={styles.scanOverlay} pointerEvents="none">
            <Animated.View style={[styles.scanLineWrap, scanLineStyle]}>
              <LinearGradient
                colors={[
                  'rgba(125, 9, 199, 0)',
                  'rgba(125, 9, 199, 0.85)',
                  'rgba(125, 9, 199, 0)',
                ]}
                style={styles.scanLineGradient}
              />
            </Animated.View>
          </View>
        )}

        {/* 1.5s hold progress border overlay */}
        {isLiveMode && holdProgress > 0 && (
          <Svg
            width={FRAME_WIDTH}
            height={FRAME_HEIGHT}
            style={styles.progressSvg}
            pointerEvents="none"
          >
            <Rect
              x={3}
              y={3}
              width={FRAME_WIDTH - 6}
              height={FRAME_HEIGHT - 6}
              rx={FRAME_RADIUS - 3}
              ry={FRAME_RADIUS - 3}
              stroke="#22C55E"
              strokeWidth={5}
              fill="none"
              strokeDasharray={perimeter}
              strokeDashoffset={strokeDashoffset}
            />
          </Svg>
        )}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 14,
  },
  pulseRing: {
    position: 'absolute',
    width: FRAME_WIDTH + 16,
    height: FRAME_HEIGHT + 16,
    borderRadius: FRAME_RADIUS + 8,
    borderWidth: 2,
    borderColor: 'rgba(139, 92, 246, 0.25)',
  },
  pulseRingReady: {
    borderColor: 'rgba(34, 197, 94, 0.45)',
  },
  ovalFrame: {
    width: FRAME_WIDTH,
    height: FRAME_HEIGHT,
    borderRadius: FRAME_RADIUS,
    overflow: 'hidden',
    backgroundColor: '#EFE3FD',
    borderWidth: 3.5,
    borderColor: '#C99BF8',
    justifyContent: 'center',
    alignItems: 'center',
  },
  ovalFrameReady: {
    borderColor: '#22C55E',
  },
  nativeCamera: {
    width: '100%',
    height: '100%',
  },
  previewImage: {
    width: '100%',
    height: '100%',
  },
  progressSvg: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  scanOverlay: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(68, 22, 127, 0.14)',
  },
  scanLineWrap: {
    width: '100%',
    height: 16,
  },
  scanLineGradient: {
    width: '100%',
    height: '100%',
  },
  permissionBox: {
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionIconBadge: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 12,
  },
  permissionTitle: {
    fontFamily: fonts.bold,
    fontSize: 16,
    color: colors.brandPrimary,
    textAlign: 'center',
  },
  permissionBody: {
    marginTop: 6,
    fontFamily: fonts.medium,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textPrimary,
    textAlign: 'center',
  },
  retryPermButton: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 9,
    borderRadius: 999,
    backgroundColor: colors.brandSecondary,
  },
  retryPermText: {
    fontFamily: fonts.bold,
    fontSize: 13,
    color: '#FFFFFF',
  },
});
