// Saved records in localStorage: best correct count, endings seen, mute. No accounts.
import type { Ending } from './run';

export interface SaveData {
  bestCorrect: number;
  endings: Ending[];
  muted: boolean;
}

const KEY = 'gourd-standard-save';
const ENDINGS: readonly string[] = ['blueRibbon', 'crooked', 'employed'];

export function loadSave(): SaveData {
  const empty: SaveData = { bestCorrect: 0, endings: [], muted: false };
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return empty;
    const v = JSON.parse(raw) as Partial<SaveData>;
    return {
      bestCorrect: typeof v.bestCorrect === 'number' && v.bestCorrect >= 0 ? Math.floor(v.bestCorrect) : 0,
      endings: Array.isArray(v.endings) ? (v.endings.filter((e) => ENDINGS.includes(e as string)) as Ending[]) : [],
      muted: v.muted === true,
    };
  } catch {
    return empty;
  }
}

export function storeSave(d: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(d));
  } catch {
    // Storage can be unavailable (private mode); the game still plays.
  }
}
