import test from 'node:test';
import assert from 'node:assert/strict';
import {
  LEGACY_PROJECTOR_STORAGE_KEYS,
  PROJECTOR_STORAGE_KEY,
  readStoredProjectorMode,
  writeStoredProjectorMode,
  type MinimalStorage,
} from './projectorModeCore';

function createMemoryStorage(initial: Record<string, string> = {}): MinimalStorage & {
  data: Map<string, string>;
} {
  const data = new Map<string, string>(Object.entries(initial));
  return {
    data,
    getItem(key: string) {
      return data.has(key) ? data.get(key)! : null;
    },
    setItem(key: string, value: string) {
      data.set(key, value);
    },
  };
}

test('defaults to false when storage is empty or unavailable', () => {
  assert.equal(readStoredProjectorMode(null), false);
  assert.equal(readStoredProjectorMode(undefined), false);
  assert.equal(readStoredProjectorMode(createMemoryStorage()), false);
});

test('reads explicit unified key before legacy keys', () => {
  const enabled = createMemoryStorage({
    [PROJECTOR_STORAGE_KEY]: '1',
    [LEGACY_PROJECTOR_STORAGE_KEYS[0]]: '0',
  });
  assert.equal(readStoredProjectorMode(enabled), true);

  const disabled = createMemoryStorage({
    [PROJECTOR_STORAGE_KEY]: '0',
    [LEGACY_PROJECTOR_STORAGE_KEYS[0]]: '1',
  });
  assert.equal(readStoredProjectorMode(disabled), false);
});

test('migrates enabled legacy per-app projector keys when unified key is missing', () => {
  for (const legacyKey of LEGACY_PROJECTOR_STORAGE_KEYS) {
    const storage = createMemoryStorage({ [legacyKey]: '1' });
    assert.equal(readStoredProjectorMode(storage), true);
  }
});

test('writes unified key as 1 or 0 and tolerates storage errors', () => {
  const storage = createMemoryStorage();
  writeStoredProjectorMode(storage, true);
  assert.equal(storage.getItem(PROJECTOR_STORAGE_KEY), '1');
  writeStoredProjectorMode(storage, false);
  assert.equal(storage.getItem(PROJECTOR_STORAGE_KEY), '0');

  const throwingStorage: MinimalStorage = {
    getItem() {
      throw new Error('blocked');
    },
    setItem() {
      throw new Error('blocked');
    },
  };
  assert.equal(readStoredProjectorMode(throwingStorage), false);
  assert.doesNotThrow(() => writeStoredProjectorMode(throwingStorage, true));
});
