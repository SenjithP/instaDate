import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, type AppStateStatus, Platform, Vibration } from 'react-native';
import { createAudioPlayer, type AudioPlayer } from 'expo-audio';
import * as Haptics from 'expo-haptics';
import {
  getDuelPreferences,
  setDuelPreferences,
  subscribeDuelPreferences,
} from '../utils/duelPreferences';

// eslint-disable-next-line @typescript-eslint/no-require-imports
const GO_BEEP_ASSET = require('../../assets/sounds/duel-go.wav');

function playWebGoBeep(): void {
  try {
    const AudioCtx =
      typeof window !== 'undefined'
        ? window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext })
            .webkitAudioContext
        : undefined;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => { void ctx.close().catch(() => {}); };
    osc.start();
    osc.stop(ctx.currentTime + 0.14);
  } catch {
    // Safe fallback if browser blocks autoplay or AudioContext is unavailable
  }
}

export type DuelPhase =
  | 'WAITING_GO'
  | 'GO'
  | 'ROUND_RESULT'
  | 'PAUSED'
  | 'FINISHED';

export type DuelRoundOutcomeType = 'WIN' | 'FALSE_START' | 'TIE' | 'VOID';

export interface DuelTapEntry {
  userId: string;
  tappedAt: string;
  reactionMs: number | null;
  falseStart: boolean;
}

export interface DuelRoundHistoryEntry {
  roundNumber: number;
  roundId: string;
  outcome: DuelRoundOutcomeType;
  winnerId: string | null;
  reason: string;
  taps: Record<string, DuelTapEntry>;
  resolvedAt: string;
}

export interface DuelPublicState {
  phase: DuelPhase;
  hostId: string;
  guestId: string;
  roundNumber: number;
  roundId: string;
  targetWins: number;
  maxScoredRounds: number;
  scores: Record<string, number>;
  cueIssuedAt: string | null;
  taps: Record<string, DuelTapEntry>;
  lastRoundOutcome: DuelRoundHistoryEntry | null;
  history: DuelRoundHistoryEntry[];
  winnerId: string | null;
}

interface UseReactionDuelParams {
  sessionId: string | undefined;
  hostId: string;
  userId: string | undefined;
  publicState: Record<string, unknown>;
  pausedInfo: { disconnectedUserId: string; graceEndsAt: string } | null;
  endedInfo: { reason: string } | null;
  sendMove: (
    moveType: string,
    moveData?: Record<string, unknown>
  ) => Promise<unknown>;
  onRefresh?: () => Promise<void> | void;
}

export function useReactionDuel({
  sessionId,
  hostId,
  userId,
  publicState,
  pausedInfo,
  endedInfo,
  sendMove,
  onRefresh,
}: UseReactionDuelParams) {
  const rawDuel = (publicState.duel ?? null) as Partial<DuelPublicState> | null;
  const [vibrationEnabled, setVibrationEnabledState] = useState(
    () => getDuelPreferences().vibrationEnabled
  );
  const [soundEnabled, setSoundEnabledState] = useState(
    () => getDuelPreferences().soundEnabled
  );

  useEffect(() => {
    return subscribeDuelPreferences((prefs) => {
      setVibrationEnabledState(prefs.vibrationEnabled);
      setSoundEnabledState(prefs.soundEnabled);
    });
  }, []);

  const setVibrationEnabled = useCallback((next: boolean) => {
    setVibrationEnabledState(next);
    setDuelPreferences({ vibrationEnabled: next });
  }, []);

  const setSoundEnabled = useCallback((next: boolean) => {
    setSoundEnabledState(next);
    setDuelPreferences({ soundEnabled: next });
  }, []);
  const [tapping, setTapping] = useState(false);
  const [tapError, setTapError] = useState<string | null>(null);

  const ackedRoundRef = useRef<string | null>(null);
  const vibratedRoundRef = useRef<string | null>(null);
  const tappedRoundRef = useRef<string | null>(null);
  const audioPlayerRef = useRef<AudioPlayer | null>(null);

  // Prepare one fresh clip per active round, so GO never races an async rewind.
  const audioRound = sessionId && soundEnabled && !pausedInfo && !endedInfo &&
    (rawDuel?.phase === 'WAITING_GO' || rawDuel?.phase === 'GO')
    ? rawDuel.roundId : null;
  useEffect(() => {
    if (Platform.OS === 'web' || !audioRound) return;
    try {
      audioPlayerRef.current = createAudioPlayer(GO_BEEP_ASSET);
    } catch {
      return; // Visual and haptic cues still work without an audio device.
    }
    return () => {
      try {
        audioPlayerRef.current?.release();
      } catch {
        // Ignore cleanup errors
      }
      audioPlayerRef.current = null;
    };
  }, [audioRound, sessionId]);

  const duel = useMemo<DuelPublicState>(() => {
    const resolvedHostId = rawDuel?.hostId || hostId;
    const resolvedGuestId = rawDuel?.guestId || '';
    return {
      phase: rawDuel?.phase ?? 'WAITING_GO',
      hostId: resolvedHostId,
      guestId: resolvedGuestId,
      roundNumber: typeof rawDuel?.roundNumber === 'number' ? rawDuel.roundNumber : 1,
      roundId: rawDuel?.roundId ?? '',
      targetWins: rawDuel?.targetWins ?? 3,
      maxScoredRounds: rawDuel?.maxScoredRounds ?? 5,
      scores: rawDuel?.scores ?? {},
      cueIssuedAt: rawDuel?.cueIssuedAt ?? null,
      taps: rawDuel?.taps ?? {},
      lastRoundOutcome: rawDuel?.lastRoundOutcome ?? null,
      history: Array.isArray(rawDuel?.history) ? rawDuel.history : [],
      winnerId: rawDuel?.winnerId ?? null,
    };
  }, [hostId, rawDuel]);

  const opponentId = useMemo(() => {
    if (!userId) return duel.guestId;
    return userId === duel.hostId ? duel.guestId : duel.hostId;
  }, [duel.guestId, duel.hostId, userId]);

  const myScore = userId ? duel.scores[userId] ?? 0 : 0;
  const opponentScore = opponentId ? duel.scores[opponentId] ?? 0 : 0;
  const hasTappedThisRound = Boolean(userId && duel.taps[userId]);
  const isFrozen = Boolean(
    pausedInfo || endedInfo || duel.phase === 'PAUSED' || duel.phase === 'FINISHED'
  );
  const canTap = Boolean(
    sessionId &&
      duel.roundId &&
      !isFrozen &&
      !hasTappedThisRound &&
      !tapping &&
      (duel.phase === 'WAITING_GO' || duel.phase === 'GO')
  );

  // Reset per-round local error when a new round starts
  useEffect(() => {
    setTapError(null);
    tappedRoundRef.current = null;
  }, [duel.roundId]);

  // Send cue acknowledgement and trigger enabled sound/vibration cues when GO fires
  useEffect(() => {
    if (!sessionId || !duel.roundId || duel.phase !== 'GO' || isFrozen) return;
    if (vibratedRoundRef.current !== duel.roundId) {
      vibratedRoundRef.current = duel.roundId;
      if (soundEnabled) {
        if (Platform.OS === 'web') {
          playWebGoBeep();
        } else {
          try {
            audioPlayerRef.current?.play();
          } catch {
            // Safe fallback on simulators/devices without audio output
          }
        }
      }
      if (vibrationEnabled) {
        try {
          if (Platform.OS !== 'web') {
            void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success)
              .catch(() => {}); // Optional feedback must never interrupt play.
          } else {
            Vibration.vibrate(120);
          }
        } catch {
          // Safe fallback on web/devices without vibration API
        }
      }
    }
    if (ackedRoundRef.current !== duel.roundId) {
      ackedRoundRef.current = duel.roundId;
      void sendMove('DUEL_CUE_ACK', { roundId: duel.roundId }).catch(() => {
        // Ignore transient ack failure; worker handles recovery
      });
    }
  }, [duel.phase, duel.roundId, isFrozen, sendMove, sessionId, soundEnabled, vibrationEnabled]);

  // Void current timing attempt fairly if app goes to background during active wait/GO
  useEffect(() => {
    if (!sessionId || !duel.roundId || isFrozen) return;
    const subscription = AppState.addEventListener(
      'change',
      (nextState: AppStateStatus) => {
        if (
          nextState !== 'active' &&
          (duel.phase === 'WAITING_GO' || duel.phase === 'GO')
        ) {
          void sendMove('DUEL_INTERRUPTED', { roundId: duel.roundId }).catch(() => {
            // Best-effort interruption notification
          });
        }
      }
    );
    return () => subscription.remove();
  }, [duel.phase, duel.roundId, isFrozen, sendMove, sessionId]);

  const sendTap = useCallback(async () => {
    if (!canTap || tappedRoundRef.current === duel.roundId) return;
    tappedRoundRef.current = duel.roundId;
    setTapping(true);
    setTapError(null);
    try {
      await sendMove('DUEL_TAP', { roundId: duel.roundId });
    } catch (err) {
      tappedRoundRef.current = null;
      const msg =
        err instanceof Error
          ? err.message
          : 'Tap could not be confirmed. Syncing latest round...';
      setTapError(msg);
      try {
        await onRefresh?.();
      } catch {
        setTapError('Could not sync the round. Check your connection and retry.');
      }
    } finally {
      setTapping(false);
    }
  }, [canTap, duel.roundId, onRefresh, sendMove]);

  return {
    duel,
    opponentId,
    myScore,
    opponentScore,
    hasTappedThisRound,
    isFrozen,
    canTap,
    tapping,
    tapError,
    vibrationEnabled,
    setVibrationEnabled,
    soundEnabled,
    setSoundEnabled,
    sendTap,
  };
}
