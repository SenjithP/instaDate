import { useCallback, useEffect, useMemo, useState } from 'react';
import { Platform } from 'react-native';
import { File, Paths } from 'expo-file-system';

function getNativeDraftFile(key: string): File {
  const safeName = key.replace(/[^A-Za-z0-9._-]/g, '_');
  return new File(Paths.document, `${safeName}.json`);
}

async function readDraftRaw(key: string): Promise<string | null> {
  if (Platform.OS === 'web') {
    return typeof window !== 'undefined' && window.localStorage
      ? window.localStorage.getItem(key)
      : null;
  }
  const file = getNativeDraftFile(key);
  if (!file.exists) return null;
  return file.text();
}

async function writeDraftRaw(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(key, value);
    }
    return;
  }
  const file = getNativeDraftFile(key);
  file.write(value);
}

async function removeDraftRaw(key: string): Promise<void> {
  if (Platform.OS === 'web') {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(key);
    }
    return;
  }
  const file = getNativeDraftFile(key);
  if (file.exists) {
    file.delete();
  }
}

export type CanvasPhase =
  | 'WAITING_TOP'
  | 'TOP_LOCKED'
  | 'BOTTOM_LOCKED'
  | 'REVEALED'
  | 'SAVE_PENDING'
  | 'SAVED_TO_CHAT'
  | 'DISCARDED'
  | 'EXPIRED';

export interface CanvasPoint {
  x: number;
  y: number;
}

export interface CanvasStroke {
  id: string;
  color: string;
  width: number;
  points: CanvasPoint[];
}

export interface CanvasPublicState {
  phase: CanvasPhase;
  hostId: string;
  guestId: string;
  topArtistId: string;
  bottomArtistId: string;
  topLocked: boolean;
  bottomLocked: boolean;
  topLockedAt: string | null;
  bottomLockedAt: string | null;
  neckMarks: CanvasPoint[] | null;
  revealedTopStrokes: CanvasStroke[] | null;
  revealedBottomStrokes: CanvasStroke[] | null;
  saveDecisions: Record<string, boolean>;
  savedMessageId: string | null;
  artworkPublished?: boolean;
  discardedBy: string | null;
  reportedPrivately: boolean;
  updatedAt: string;
}

interface UsePassTheCanvasParams {
  sessionId: string | undefined;
  hostId: string;
  userId: string | undefined;
  publicState: Record<string, unknown>;
  privateState: Record<string, unknown>;
  sendMove: (
    moveType: string,
    moveData?: Record<string, unknown>
  ) => Promise<unknown>;
  onRefresh?: () => Promise<void> | void;
}

export function usePassTheCanvas({
  sessionId,
  hostId,
  userId,
  publicState,
  privateState,
  sendMove,
  onRefresh,
}: UsePassTheCanvasParams) {
  const raw = (publicState.canvas ?? null) as Partial<CanvasPublicState> | null;
  const [submitting, setSubmitting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [reportedLocal, setReportedLocal] = useState(false);

  const canvas = useMemo<CanvasPublicState>(() => {
    const resolvedHostId = raw?.hostId || hostId;
    const resolvedGuestId = raw?.guestId || '';
    return {
      phase: raw?.phase ?? 'WAITING_TOP',
      hostId: resolvedHostId,
      guestId: resolvedGuestId,
      topArtistId: raw?.topArtistId || resolvedHostId,
      bottomArtistId: raw?.bottomArtistId || resolvedGuestId,
      topLocked: Boolean(raw?.topLocked),
      bottomLocked: Boolean(raw?.bottomLocked),
      topLockedAt: raw?.topLockedAt ?? null,
      bottomLockedAt: raw?.bottomLockedAt ?? null,
      neckMarks: Array.isArray(raw?.neckMarks) ? raw!.neckMarks : null,
      revealedTopStrokes: Array.isArray(raw?.revealedTopStrokes)
        ? raw!.revealedTopStrokes
        : null,
      revealedBottomStrokes: Array.isArray(raw?.revealedBottomStrokes)
        ? raw!.revealedBottomStrokes
        : null,
      saveDecisions: (raw?.saveDecisions ?? {}) as Record<string, boolean>,
      savedMessageId: raw?.savedMessageId ?? null,
      ...(typeof raw?.artworkPublished === 'boolean'
        ? { artworkPublished: raw.artworkPublished }
        : {}),
      discardedBy: raw?.discardedBy ?? null,
      reportedPrivately: Boolean(raw?.reportedPrivately),
      updatedAt: raw?.updatedAt ?? '',
    };
  }, [hostId, raw]);

  const isTopArtist = Boolean(userId && userId === canvas.topArtistId);
  const isBottomArtist = Boolean(userId && userId === canvas.bottomArtistId);
  const myTopStrokes = Array.isArray(privateState.myTopStrokes)
    ? (privateState.myTopStrokes as CanvasStroke[])
    : null;
  const myBottomStrokes = Array.isArray(privateState.myBottomStrokes)
    ? (privateState.myBottomStrokes as CanvasStroke[])
    : null;
  const mySaveDecision = userId ? canvas.saveDecisions[userId] : undefined;

  const safeRefresh = useCallback(async () => {
    try {
      await onRefresh?.();
    } catch {
      // Preserve UI recovery state even if refresh fails temporarily
    }
  }, [onRefresh]);

  const runMove = useCallback(
    async (
      moveType: string,
      moveData: Record<string, unknown>,
      fallbackMsg: string
    ): Promise<boolean> => {
      if (!sessionId || submitting) return false;
      setSubmitting(true);
      setActionError(null);
      try {
        const res = await sendMove(moveType, moveData);
        if (!res) {
          setActionError(`${fallbackMsg} — please retry.`);
          await safeRefresh();
          return false;
        }
        return true;
      } catch (err) {
        setActionError(err instanceof Error ? err.message : fallbackMsg);
        await safeRefresh();
        return false;
      } finally {
        setSubmitting(false);
      }
    },
    [safeRefresh, sendMove, sessionId, submitting]
  );

  const submitTop = useCallback(
    (strokes: CanvasStroke[], neckMarks: CanvasPoint[]) =>
      runMove(
        'SUBMIT_TOP',
        { strokes, neckMarks },
        'Could not send top half'
      ),
    [runMove]
  );

  const submitBottom = useCallback(
    (strokes: CanvasStroke[]) =>
      runMove('SUBMIT_BOTTOM', { strokes }, 'Could not send bottom half'),
    [runMove]
  );

  const reveal = useCallback(
    () => runMove('REVEAL', {}, 'Could not reveal combined drawing'),
    [runMove]
  );

  const sendSaveDecision = useCallback(
    (saveToChat: boolean) =>
      runMove(
        'SAVE_DECISION',
        { saveToChat },
        'Could not record save decision'
      ),
    [runMove]
  );

  const draftKey =
    sessionId && userId
      ? `g67_canvas_draft_${sessionId}_${userId}_${isTopArtist ? 'top' : 'bottom'}`.replace(
          /[^A-Za-z0-9._-]/g,
          '_'
        )
      : null;

  const [draftStrokes, setDraftStrokes] = useState<CanvasStroke[] | null>(null);
  const [draftMarks, setDraftMarks] = useState<CanvasPoint[] | null>(null);

  useEffect(() => {
    if (!draftKey) return;
    let active = true;
    void readDraftRaw(draftKey)
      .then((rawDraft: string | null) => {
        if (!active || !rawDraft) return;
        const parsed = JSON.parse(rawDraft) as {
          strokes?: CanvasStroke[];
          neckMarks?: CanvasPoint[];
        };
        if (Array.isArray(parsed.strokes)) setDraftStrokes(parsed.strokes);
        if (Array.isArray(parsed.neckMarks)) setDraftMarks(parsed.neckMarks);
      })
      .catch(() => {
        // Non-blocking draft restore
      });
    return () => {
      active = false;
    };
  }, [draftKey]);

  const saveDraft = useCallback(
    (strokes: CanvasStroke[], neckMarks?: CanvasPoint[]) => {
      if (!draftKey) return;
      void writeDraftRaw(
        draftKey,
        JSON.stringify({ strokes, ...(neckMarks ? { neckMarks } : {}) })
      ).catch(() => {});
    },
    [draftKey]
  );

  const clearDraft = useCallback(() => {
    setDraftStrokes(null);
    setDraftMarks(null);
    if (!draftKey) return;
    void removeDraftRaw(draftKey).catch(() => {});
  }, [draftKey]);

  // Clear drafts once the half is submitted, discarded, or expired
  useEffect(() => {
    if (
      (isTopArtist && canvas.topLocked) ||
      (isBottomArtist && canvas.bottomLocked) ||
      canvas.phase === 'DISCARDED' ||
      canvas.phase === 'EXPIRED' ||
      canvas.phase === 'SAVED_TO_CHAT'
    ) {
      clearDraft();
    }
  }, [
    canvas.bottomLocked,
    canvas.phase,
    canvas.topLocked,
    clearDraft,
    isBottomArtist,
    isTopArtist,
  ]);

  const discard = useCallback(
    () => runMove('DISCARD', {}, 'Could not discard drawing'),
    [runMove]
  );

  const report = useCallback(
    async (reason = 'INAPPROPRIATE_DRAWING'): Promise<boolean> => {
      const ok = await runMove(
        'CANVAS_REPORT',
        { reason },
        'Could not submit private report'
      );
      if (ok) setReportedLocal(true);
      return ok;
    },
    [runMove]
  );

  return {
    canvas,
    isTopArtist,
    isBottomArtist,
    myTopStrokes,
    myBottomStrokes,
    mySaveDecision,
    submitting,
    actionError,
    reported: reportedLocal || canvas.reportedPrivately,
    draftStrokes,
    draftMarks,
    saveDraft,
    clearDraft,
    submitTop,
    submitBottom,
    reveal,
    sendSaveDecision,
    discard,
    report,
  };
}
