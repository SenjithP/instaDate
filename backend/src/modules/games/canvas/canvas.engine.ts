import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
} from '../../../utils/errors.js';

export const CANVAS_MAX_BATCH_BYTES = 32 * 1024;
export const CANVAS_MAX_HALF_STROKES = 250;
export const CANVAS_MIN_NECK_MARK_DISTANCE = 0.05;
export const CANVAS_INACTIVITY_TTL_MS = 24 * 60 * 60 * 1000;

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

export interface CanvasReportEntry {
  reporterId: string;
  reason: string;
  reportedAt: string;
  topStrokesSnapshot: CanvasStroke[] | null;
  bottomStrokesSnapshot: CanvasStroke[] | null;
}

export interface CanvasPrivateState {
  topStrokes: CanvasStroke[] | null;
  bottomStrokes: CanvasStroke[] | null;
  reports: CanvasReportEntry[];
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

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

export function validateCanvasPoint(point: CanvasPoint, label = 'point'): CanvasPoint {
  if (
    !point ||
    typeof point.x !== 'number' ||
    typeof point.y !== 'number' ||
    !Number.isFinite(point.x) ||
    !Number.isFinite(point.y) ||
    point.x < 0 ||
    point.x > 1 ||
    point.y < 0 ||
    point.y > 1
  ) {
    throw new BadRequestError(
      `Invalid ${label}: coordinates must be finite numbers within 0..1`,
      'INVALID_CANVAS_POINT'
    );
  }
  return {
    x: Number(point.x.toFixed(4)),
    y: Number(point.y.toFixed(4)),
  };
}

export function validateNeckMarks(marks: CanvasPoint[]): [CanvasPoint, CanvasPoint] {
  if (!Array.isArray(marks) || marks.length !== 2 || !marks[0] || !marks[1]) {
    throw new BadRequestError(
      'Exactly two joining neck marks are required',
      'INVALID_NECK_MARKS'
    );
  }
  const m1 = validateCanvasPoint(marks[0], 'neckMark[0]');
  const m2 = validateCanvasPoint(marks[1], 'neckMark[1]');
  const horizontalGap = Math.abs(m1.x - m2.x);
  if (horizontalGap < CANVAS_MIN_NECK_MARK_DISTANCE) {
    throw new BadRequestError(
      'Joining marks must be horizontally separated across the neck line',
      'INVALID_NECK_MARKS'
    );
  }
  if (m1.y < 0.85 || m2.y < 0.85) {
    throw new BadRequestError(
      'Joining marks must be placed near the bottom joining edge (y >= 0.85)',
      'INVALID_NECK_MARKS'
    );
  }
  // Normalize left-to-right order so bottom half always renders consistently
  return m1.x <= m2.x ? [m1, m2] : [m2, m1];
}

export function validateAndDedupeStrokes(strokes: CanvasStroke[]): CanvasStroke[] {
  if (!Array.isArray(strokes) || strokes.length === 0) {
    throw new BadRequestError(
      'At least one stroke is required to send your half',
      'EMPTY_CANVAS_HALF'
    );
  }
  const bytes = Buffer.byteLength(JSON.stringify(strokes), 'utf8');
  if (bytes > CANVAS_MAX_BATCH_BYTES) {
    throw new BadRequestError(
      'Drawing payload exceeds 32 KB limit',
      'CANVAS_PAYLOAD_TOO_LARGE'
    );
  }
  const seen = new Set<string>();
  const cleaned: CanvasStroke[] = [];
  for (const s of strokes) {
    if (!s || typeof s.id !== 'string' || !s.id.trim()) {
      throw new BadRequestError('Each stroke must include a valid id', 'INVALID_STROKE');
    }
    if (seen.has(s.id)) continue;
    if (!Array.isArray(s.points) || s.points.length === 0) {
      throw new BadRequestError('Each stroke must contain at least one point', 'INVALID_STROKE');
    }
    const pts = s.points.map((p, idx) => validateCanvasPoint(p, `stroke.points[${idx}]`));
    seen.add(s.id);
    cleaned.push({
      id: s.id.trim().slice(0, 64),
      color: typeof s.color === 'string' && s.color.trim() ? s.color.trim().slice(0, 24) : '#1E293B',
      width:
        typeof s.width === 'number' && Number.isFinite(s.width)
          ? Math.min(24, Math.max(1, Number(s.width.toFixed(2))))
          : 4,
      points: pts,
    });
  }
  if (cleaned.length > CANVAS_MAX_HALF_STROKES) {
    throw new BadRequestError(
      `Drawing half exceeds maximum of ${CANVAS_MAX_HALF_STROKES} strokes`,
      'CANVAS_STROKE_LIMIT_REACHED'
    );
  }
  return cleaned;
}

export function createInitialCanvasState(
  hostId: string,
  guestId: string,
  nowMs = Date.now()
): { state: CanvasPublicState; privateCanvas: CanvasPrivateState } {
  if (!hostId || !guestId || hostId === guestId) {
    throw new BadRequestError(
      'Pass-the-Canvas requires two distinct players',
      'INVALID_PLAYERS'
    );
  }
  return {
    state: {
      phase: 'WAITING_TOP',
      hostId,
      guestId,
      topArtistId: hostId,
      bottomArtistId: guestId,
      topLocked: false,
      bottomLocked: false,
      topLockedAt: null,
      bottomLockedAt: null,
      neckMarks: null,
      revealedTopStrokes: null,
      revealedBottomStrokes: null,
      saveDecisions: {},
      savedMessageId: null,
      artworkPublished: false,
      discardedBy: null,
      reportedPrivately: false,
      updatedAt: new Date(nowMs).toISOString(),
    },
    privateCanvas: {
      topStrokes: null,
      bottomStrokes: null,
      reports: [],
    },
  };
}

export function submitCanvasTop(
  current: CanvasPublicState,
  privateCanvas: CanvasPrivateState,
  input: {
    actorId: string;
    strokes: CanvasStroke[];
    neckMarks: CanvasPoint[];
    nowMs?: number;
  }
): { state: CanvasPublicState; privateCanvas: CanvasPrivateState } {
  if (input.actorId !== current.topArtistId) {
    throw new ForbiddenError('Only the top artist can submit the top half', 'NOT_TOP_ARTIST');
  }
  if (current.topLocked || current.phase !== 'WAITING_TOP') {
    throw new ConflictError('Top half is already locked and cannot be replaced', 'TOP_ALREADY_LOCKED');
  }
  const cleanedStrokes = validateAndDedupeStrokes(input.strokes);
  const cleanedMarks = validateNeckMarks(input.neckMarks);
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

  const nextState = clone(current);
  const nextPrivate = clone(privateCanvas);
  nextState.phase = 'TOP_LOCKED';
  nextState.topLocked = true;
  nextState.topLockedAt = nowIso;
  // Expose ONLY the two joining marks publicly; topStrokes remain strictly private!
  nextState.neckMarks = cleanedMarks;
  nextState.revealedTopStrokes = null;
  nextState.revealedBottomStrokes = null;
  nextState.updatedAt = nowIso;
  nextPrivate.topStrokes = cleanedStrokes;

  return { state: nextState, privateCanvas: nextPrivate };
}

export function submitCanvasBottom(
  current: CanvasPublicState,
  privateCanvas: CanvasPrivateState,
  input: {
    actorId: string;
    strokes: CanvasStroke[];
    nowMs?: number;
  }
): { state: CanvasPublicState; privateCanvas: CanvasPrivateState } {
  if (input.actorId !== current.bottomArtistId) {
    throw new ForbiddenError(
      'Only the bottom artist can submit the bottom half',
      'NOT_BOTTOM_ARTIST'
    );
  }
  if (!current.topLocked || current.phase === 'WAITING_TOP') {
    throw new ConflictError(
      'Wait for the top half and joining marks before submitting the bottom half',
      'TOP_NOT_READY'
    );
  }
  if (current.bottomLocked || current.phase !== 'TOP_LOCKED') {
    throw new ConflictError(
      'Bottom half is already locked and cannot be replaced',
      'BOTTOM_ALREADY_LOCKED'
    );
  }
  const cleanedStrokes = validateAndDedupeStrokes(input.strokes);
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();

  const nextState = clone(current);
  const nextPrivate = clone(privateCanvas);
  nextState.phase = 'BOTTOM_LOCKED';
  nextState.bottomLocked = true;
  nextState.bottomLockedAt = nowIso;
  // Still keep strokes hidden until explicit REVEAL
  nextState.revealedTopStrokes = null;
  nextState.revealedBottomStrokes = null;
  nextState.updatedAt = nowIso;
  nextPrivate.bottomStrokes = cleanedStrokes;

  return { state: nextState, privateCanvas: nextPrivate };
}

export function revealCanvas(
  current: CanvasPublicState,
  privateCanvas: CanvasPrivateState,
  input: { actorId: string; nowMs?: number }
): { state: CanvasPublicState; alreadyRevealed: boolean } {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this canvas session', 'FORBIDDEN');
  }
  if (current.phase === 'REVEALED' || current.phase === 'SAVED_TO_CHAT') {
    return { state: clone(current), alreadyRevealed: true };
  }
  if (
    current.phase !== 'BOTTOM_LOCKED' ||
    !current.topLocked ||
    !current.bottomLocked ||
    !privateCanvas.topStrokes ||
    !privateCanvas.bottomStrokes
  ) {
    throw new ConflictError(
      'Both halves must be locked before revealing the combined drawing',
      'HALVES_NOT_LOCKED'
    );
  }
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const nextState = clone(current);
  nextState.phase = 'REVEALED';
  nextState.revealedTopStrokes = clone(privateCanvas.topStrokes);
  nextState.revealedBottomStrokes = clone(privateCanvas.bottomStrokes);
  nextState.updatedAt = nowIso;
  return { state: nextState, alreadyRevealed: false };
}

export function recordCanvasSaveDecision(
  current: CanvasPublicState,
  input: { actorId: string; agree: boolean; nowMs?: number }
): {
  state: CanvasPublicState;
  shouldSaveToChat: boolean;
  discarded: boolean;
  alreadyFinalized: boolean;
} {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this canvas session', 'FORBIDDEN');
  }
  if (current.phase === 'SAVED_TO_CHAT') {
    return {
      state: clone(current),
      shouldSaveToChat: false,
      discarded: false,
      alreadyFinalized: true,
    };
  }
  if (current.phase === 'SAVE_PENDING') {
    return {
      state: clone(current),
      shouldSaveToChat: true,
      discarded: false,
      alreadyFinalized: false,
    };
  }
  if (current.phase === 'DISCARDED' || current.phase === 'EXPIRED') {
    return {
      state: clone(current),
      shouldSaveToChat: false,
      discarded: true,
      alreadyFinalized: true,
    };
  }
  if (current.phase !== 'REVEALED') {
    throw new ConflictError(
      'Save decision is only available after the drawing is revealed',
      'NOT_REVEALED'
    );
  }
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const nextState = clone(current);
  nextState.saveDecisions[input.actorId] = input.agree;
  nextState.updatedAt = nowIso;

  if (!input.agree) {
    nextState.phase = 'DISCARDED';
    nextState.discardedBy = input.actorId;
    nextState.revealedTopStrokes = null;
    nextState.revealedBottomStrokes = null;
    return {
      state: nextState,
      shouldSaveToChat: false,
      discarded: true,
      alreadyFinalized: false,
    };
  }

  const bothAgreed = Boolean(
    nextState.saveDecisions[nextState.hostId] === true &&
      nextState.saveDecisions[nextState.guestId] === true
  );
  if (bothAgreed) {
    // Transition to recoverable SAVE_PENDING first; only move to SAVED_TO_CHAT after chat message write succeeds!
    nextState.phase = 'SAVE_PENDING';
    return {
      state: nextState,
      shouldSaveToChat: true,
      discarded: false,
      alreadyFinalized: false,
    };
  }
  return {
    state: nextState,
    shouldSaveToChat: false,
    discarded: false,
    alreadyFinalized: false,
  };
}

export function discardCanvas(
  current: CanvasPublicState,
  input: { actorId: string; nowMs?: number }
): { state: CanvasPublicState; alreadyFinalized: boolean } {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this canvas session', 'FORBIDDEN');
  }
  if (current.phase === 'DISCARDED' || current.phase === 'EXPIRED') {
    return { state: clone(current), alreadyFinalized: true };
  }
  if (current.phase === 'SAVE_PENDING') {
    throw new ConflictError(
      'Drawing save is in progress; cannot discard until resolved',
      'SAVE_IN_PROGRESS'
    );
  }
  if (current.phase === 'SAVED_TO_CHAT') {
    throw new ConflictError(
      'Saved drawing cannot be discarded after mutual chat save',
      'ALREADY_SAVED'
    );
  }
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const nextState = clone(current);
  nextState.phase = 'DISCARDED';
  nextState.discardedBy = input.actorId;
  nextState.revealedTopStrokes = null;
  nextState.revealedBottomStrokes = null;
  nextState.updatedAt = nowIso;
  return { state: nextState, alreadyFinalized: false };
}

export function reportCanvasPrivately(
  current: CanvasPublicState,
  privateCanvas: CanvasPrivateState,
  input: { actorId: string; reason: string; nowMs?: number }
): { state: CanvasPublicState; privateCanvas: CanvasPrivateState } {
  if (input.actorId !== current.hostId && input.actorId !== current.guestId) {
    throw new ForbiddenError('Not a participant in this canvas session', 'FORBIDDEN');
  }
  const nowIso = new Date(input.nowMs ?? Date.now()).toISOString();
  const nextState = clone(current);
  const nextPrivate = clone(privateCanvas);
  nextPrivate.reports.push({
    reporterId: input.actorId,
    reason: input.reason.trim().slice(0, 120) || 'INAPPROPRIATE_DRAWING',
    reportedAt: nowIso,
    topStrokesSnapshot: privateCanvas.topStrokes ? clone(privateCanvas.topStrokes) : null,
    bottomStrokesSnapshot: privateCanvas.bottomStrokes
      ? clone(privateCanvas.bottomStrokes)
      : null,
  });
  nextState.reportedPrivately = true;
  if (nextState.phase !== 'SAVED_TO_CHAT' || nextState.artworkPublished === false || !nextState.savedMessageId) {
    nextState.savedMessageId = null;
    nextState.phase = 'DISCARDED';
    nextState.discardedBy = input.actorId;
    nextState.revealedTopStrokes = null;
    nextState.revealedBottomStrokes = null;
  }
  nextState.updatedAt = nowIso;
  return { state: nextState, privateCanvas: nextPrivate };
}
