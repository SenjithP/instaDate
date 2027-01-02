export interface DuelCuePreferences {
  soundEnabled: boolean;
  vibrationEnabled: boolean;
}

const STORAGE_KEY = 'meetnow_duel_cue_prefs';

function loadInitial(): DuelCuePreferences {
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      const raw = window.sessionStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as Partial<DuelCuePreferences>;
        return {
          soundEnabled: parsed.soundEnabled !== false,
          vibrationEnabled: parsed.vibrationEnabled !== false,
        };
      }
    }
  } catch {
    // Ignore storage errors
  }
  return { soundEnabled: true, vibrationEnabled: true };
}

let currentPrefs: DuelCuePreferences = loadInitial();
const listeners = new Set<(prefs: DuelCuePreferences) => void>();

export function getDuelPreferences(): DuelCuePreferences {
  return { ...currentPrefs };
}

export function setDuelPreferences(patch: Partial<DuelCuePreferences>): DuelCuePreferences {
  currentPrefs = {
    ...currentPrefs,
    ...patch,
  };
  try {
    if (typeof window !== 'undefined' && window.sessionStorage) {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(currentPrefs));
    }
  } catch {
    // Ignore storage errors
  }
  for (const listener of listeners) {
    listener({ ...currentPrefs });
  }
  return { ...currentPrefs };
}

export function subscribeDuelPreferences(
  listener: (prefs: DuelCuePreferences) => void
): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
