import { useEffect, useRef, useState } from 'react';
import type { VerificationGesture } from '../../services/authApi';

export interface MediaPipeDetectionState {
  isModelReady: boolean;
  hasSingleFace: boolean;
  isLightingGood: boolean;
  hasMatchingGesture: boolean;
  gestureConfidence: number;
  statusHint: string;
}

const GESTURE_TO_MEDIAPIPE: Record<VerificationGesture, string> = {
  VICTORY: 'Victory',
  THUMB_UP: 'Thumb_Up',
  OPEN_PALM: 'Open_Palm',
};

const GESTURE_FRIENDLY_LABEL: Record<VerificationGesture, string> = {
  VICTORY: 'peace sign',
  THUMB_UP: 'thumbs up',
  OPEN_PALM: 'open palm',
};

function estimateFrameBrightness(
  video: HTMLVideoElement,
  scratchCanvas: HTMLCanvasElement
): number {
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) return 128;
  scratchCanvas.width = 48;
  scratchCanvas.height = 48;
  ctx.drawImage(video, 0, 0, 48, 48);
  const { data } = ctx.getImageData(0, 0, 48, 48);
  let sum = 0;
  for (let i = 0; i < data.length; i += 4) {
    sum += 0.299 * data[i]! + 0.587 * data[i + 1]! + 0.114 * data[i + 2]!;
  }
  return sum / (data.length / 4);
}

export function useWebMediaPipeVerifier(options: {
  enabled: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  targetGesture: VerificationGesture | null;
}): MediaPipeDetectionState {
  const { enabled, videoRef, targetGesture } = options;

  const [state, setState] = useState<MediaPipeDetectionState>({
    isModelReady: false,
    hasSingleFace: false,
    isLightingGood: true,
    hasMatchingGesture: false,
    gestureConfidence: 0,
    statusHint: 'Initializing live pose check...',
  });

  const faceDetectorRef = useRef<{
    detectForVideo: (
      video: HTMLVideoElement,
      timestampMs: number
    ) => { detections: { boundingBox?: { originX: number; width: number } }[] };
    close?: () => void;
  } | null>(null);

  const gestureRecognizerRef = useRef<{
    recognizeForVideo: (
      video: HTMLVideoElement,
      timestampMs: number
    ) => {
      gestures?: { categoryName: string; score: number }[][];
    };
    close?: () => void;
  } | null>(null);

  const modelFailedRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    async function loadModels() {
      try {
        // Load browser ESM bundle at runtime so Metro does not fail parsing MediaPipe's internal dynamic import()
        const dynamicImport = new Function('u', 'return import(u)') as (
          url: string
        ) => Promise<typeof import('@mediapipe/tasks-vision')>;
        const vision = await dynamicImport(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/vision_bundle.mjs'
        );
        const fileset = await vision.FilesetResolver.forVisionTasks(
          'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm'
        );

        const [faceDetector, gestureRecognizer] = await Promise.all([
          vision.FaceDetector.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/face_detector/blaze_face_short_range/float16/1/blaze_face_short_range.tflite',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            minDetectionConfidence: 0.55,
          }),
          vision.GestureRecognizer.createFromOptions(fileset, {
            baseOptions: {
              modelAssetPath:
                'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task',
              delegate: 'GPU',
            },
            runningMode: 'VIDEO',
            numHands: 1,
            minHandDetectionConfidence: 0.5,
            minHandPresenceConfidence: 0.5,
            minTrackingConfidence: 0.5,
          }),
        ]);

        if (cancelled) {
          faceDetector.close();
          gestureRecognizer.close();
          return;
        }

        faceDetectorRef.current = faceDetector;
        gestureRecognizerRef.current = gestureRecognizer;
        modelFailedRef.current = false;
        setState((prev) => ({
          ...prev,
          isModelReady: true,
          statusHint: 'Center your face inside the oval',
        }));
      } catch {
        if (!cancelled) {
          modelFailedRef.current = true;
          setState({
            isModelReady: false,
            hasSingleFace: false,
            isLightingGood: false,
            hasMatchingGesture: false,
            gestureConfidence: 0,
            statusHint: 'Unable to load pose verification model. Check your connection and retry.',
          });
        }
      }
    }

    void loadModels();

    return () => {
      cancelled = true;
      faceDetectorRef.current?.close?.();
      gestureRecognizerRef.current?.close?.();
      faceDetectorRef.current = null;
      gestureRecognizerRef.current = null;
    };
  }, [enabled]);

  useEffect(() => {
    if (!enabled || !targetGesture) return;

    const scratchCanvas = document.createElement('canvas');
    let rafId = 0;
    let lastCheck = 0;

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (now - lastCheck < 130) return;
      lastCheck = now;

      const video = videoRef.current;
      if (!video || video.readyState < 2 || modelFailedRef.current) return;

      const faceDetector = faceDetectorRef.current;
      const gestureRecognizer = gestureRecognizerRef.current;
      if (!faceDetector || !gestureRecognizer) return;

      const brightness = estimateFrameBrightness(video, scratchCanvas);
      const isLightingGood = brightness >= 38;

      const faceResult = faceDetector.detectForVideo(video, now);
      const detections = faceResult.detections ?? [];
      const hasSingleFace = detections.length === 1;

      const gestureResult = gestureRecognizer.recognizeForVideo(video, now);
      const expectedCategory = GESTURE_TO_MEDIAPIPE[targetGesture];
      const topGesture = gestureResult.gestures?.[0]?.[0];
      const hasMatchingGesture =
        Boolean(topGesture) &&
        topGesture!.categoryName === expectedCategory &&
        topGesture!.score >= 0.55;

      let statusHint = 'Ready! Hold steady...';
      if (!isLightingGood) {
        statusHint = 'Move to brighter lighting';
      } else if (detections.length === 0) {
        statusHint = 'Center your face inside the oval';
      } else if (detections.length > 1) {
        statusHint = 'Only 1 person should be in frame';
      } else if (!hasMatchingGesture) {
        statusHint = `Show the ${GESTURE_FRIENDLY_LABEL[targetGesture]} next to your face`;
      }

      setState({
        isModelReady: true,
        hasSingleFace,
        isLightingGood,
        hasMatchingGesture,
        gestureConfidence: topGesture?.score ?? 0,
        statusHint,
      });
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [enabled, targetGesture, videoRef]);

  return state;
}
