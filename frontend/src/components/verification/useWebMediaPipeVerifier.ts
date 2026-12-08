import type { VerificationGesture } from '../../services/authApi';

export interface MediaPipeDetectionState {
  isModelReady: boolean;
  hasSingleFace: boolean;
  isLightingGood: boolean;
  hasMatchingGesture: boolean;
  gestureConfidence: number;
  statusHint: string;
}

export function useWebMediaPipeVerifier(_options: {
  enabled: boolean;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  targetGesture: VerificationGesture | null;
}): MediaPipeDetectionState {
  return {
    isModelReady: true,
    hasSingleFace: true,
    isLightingGood: true,
    hasMatchingGesture: true,
    gestureConfidence: 0.85,
    statusHint: 'Center your face & hold your pose',
  };
}
