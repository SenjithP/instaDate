export interface PendingInterestState {
  id: string;
  toUserId: string;
  toName: string;
  expiresAt: string;
}

export type WithdrawalOutcome =
  | { kind: 'IGNORED' }
  | { kind: 'WITHDRAWN'; interestId: string; clearPending: true; refresh: true; message: string }
  | { kind: 'EXPIRED'; interestId: string; clearPending: true; refresh: true; message: string }
  | { kind: 'ALREADY_HANDLED'; interestId: string; clearPending: true; refresh: true; message: string }
  | { kind: 'FORBIDDEN'; interestId: string; clearPending: true; refresh: true; message: string }
  | { kind: 'NOT_FOUND'; interestId: string; clearPending: true; refresh: true; message: string }
  | { kind: 'RETRYABLE_ERROR'; interestId: string; clearPending: false; refresh: false; message: string };

export function upsertPendingInterest(
  list: PendingInterestState[],
  item: PendingInterestState,
  nowMs = Date.now()
): PendingInterestState[] {
  const pruned = pruneExpiredPendingInterests(list, nowMs);
  if (new Date(item.expiresAt).getTime() <= nowMs) {
    return pruned;
  }
  const filtered = pruned.filter(
    (entry) => entry.id !== item.id && entry.toUserId !== item.toUserId
  );
  return [item, ...filtered];
}

export function removePendingInterestById(
  list: PendingInterestState[],
  interestId: string
): PendingInterestState[] {
  return list.filter((entry) => entry.id !== interestId);
}

export function removePendingInterestByPeerId(
  list: PendingInterestState[],
  peerUserId: string | undefined | null
): PendingInterestState[] {
  if (!peerUserId) return list;
  return list.filter((entry) => entry.toUserId !== peerUserId);
}

export function pruneExpiredPendingInterests(
  list: PendingInterestState[],
  nowMs = Date.now()
): PendingInterestState[] {
  return list.filter((entry) => {
    const exp = new Date(entry.expiresAt).getTime();
    return Number.isFinite(exp) && exp > nowMs;
  });
}

export function reconcilePendingInterestsFromServer(
  serverItems: PendingInterestState[],
  nowMs = Date.now()
): PendingInterestState[] {
  const seen = new Set<string>();
  const result: PendingInterestState[] = [];
  for (const item of serverItems) {
    const exp = new Date(item.expiresAt).getTime();
    if (!Number.isFinite(exp) || exp <= nowMs) continue;
    if (seen.has(item.id) || seen.has(item.toUserId)) continue;
    seen.add(item.id);
    seen.add(item.toUserId);
    result.push(item);
  }
  return result;
}

export async function executeWithdrawInterest(params: {
  pendingInterest: PendingInterestState | null;
  isWithdrawing: boolean;
  withdrawFn: (interestId: string) => Promise<unknown>;
}): Promise<WithdrawalOutcome> {
  if (params.isWithdrawing || !params.pendingInterest) {
    return { kind: 'IGNORED' };
  }

  const interestId = params.pendingInterest.id;
  try {
    await params.withdrawFn(interestId);
    return {
      kind: 'WITHDRAWN',
      interestId,
      clearPending: true,
      refresh: true,
      message: 'Interest withdrawn.',
    };
  } catch (err: unknown) {
    const code =
      err && typeof err === 'object' && 'code' in err
        ? String((err as { code?: unknown }).code ?? '')
        : '';

    if (code === 'INTEREST_EXPIRED') {
      return {
        kind: 'EXPIRED',
        interestId,
        clearPending: true,
        refresh: true,
        message: 'This interest has already expired.',
      };
    }
    if (code === 'INTEREST_ALREADY_HANDLED') {
      return {
        kind: 'ALREADY_HANDLED',
        interestId,
        clearPending: true,
        refresh: true,
        message: 'This interest was already accepted or handled.',
      };
    }
    if (code === 'FORBIDDEN') {
      return {
        kind: 'FORBIDDEN',
        interestId,
        clearPending: true,
        refresh: true,
        message: 'You are not authorized to withdraw this interest.',
      };
    }
    if (code === 'INTEREST_NOT_FOUND') {
      return {
        kind: 'NOT_FOUND',
        interestId,
        clearPending: true,
        refresh: true,
        message: 'Interest is no longer active.',
      };
    }

    return {
      kind: 'RETRYABLE_ERROR',
      interestId,
      clearPending: false,
      refresh: false,
      message: 'Could not withdraw interest right now. Please try again.',
    };
  }
}
