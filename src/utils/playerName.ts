const STORAGE_KEY = 'sw_saved_player_name';

export function getSavedPlayerName(fallback = '플레이어 1'): string {
  if (typeof window === 'undefined') return fallback;
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    if (saved && saved.trim()) return saved.trim();
  } catch {
    // ignore storage errors
  }
  return fallback;
}

export function savePlayerName(name: string): void {
  if (typeof window === 'undefined') return;
  try {
    const trimmed = name.trim();
    if (trimmed) {
      window.localStorage.setItem(STORAGE_KEY, trimmed);
    }
  } catch {
    // ignore storage errors
  }
}
