export const PROJECTOR_STORAGE_KEY = 'je_projector_mode';

export const LEGACY_PROJECTOR_STORAGE_KEYS = [
  'je_pesca_projector_mode',
  'je_orden_projector',
  'je_escape_projector',
  'je_subasta_high_contrast',
] as const;

export interface MinimalStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function readStoredProjectorMode(storage: MinimalStorage | null | undefined): boolean {
  if (!storage) return false;
  try {
    const unified = storage.getItem(PROJECTOR_STORAGE_KEY);
    if (unified === '1') return true;
    if (unified === '0') return false;
    for (const key of LEGACY_PROJECTOR_STORAGE_KEYS) {
      if (storage.getItem(key) === '1') return true;
    }
    return false;
  } catch {
    return false;
  }
}

export function writeStoredProjectorMode(
  storage: MinimalStorage | null | undefined,
  enabled: boolean,
): void {
  if (!storage) return;
  try {
    storage.setItem(PROJECTOR_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // Ignore storage errors (private browsing, quota exceeded, etc.)
  }
}

export function applyProjectorModeToDocument(enabled: boolean): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  root.classList.toggle('projector-mode', enabled);
  if (enabled) {
    root.setAttribute('data-projector', 'true');
  } else {
    root.removeAttribute('data-projector');
  }
}
