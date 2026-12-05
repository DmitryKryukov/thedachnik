export type StorageReadResult =
  | { ok: true; value: string | null }
  | { ok: false; error: unknown };

export type StorageWriteResult = { ok: true } | { ok: false; error: unknown };

// A failed read must not turn an empty fallback into an overwrite of the
// original data. Explicit recovery/import may unlock the affected key.
const protectedKeys = new Map<string, unknown>();

export function protectStorageKey(key: string, error: unknown): void {
  protectedKeys.set(key, error);
}

export function allowStorageWrites(key: string): void {
  protectedKeys.delete(key);
}

export function readStorageValue(key: string): StorageReadResult {
  try {
    return { ok: true, value: localStorage.getItem(key) };
  } catch (error) {
    protectStorageKey(key, error);
    return { ok: false, error };
  }
}

export function writeStorageValue(key: string, value: string): StorageWriteResult {
  if (protectedKeys.has(key)) {
    return { ok: false, error: protectedKeys.get(key) };
  }
  try {
    localStorage.setItem(key, value);
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}

// Ошибка чтения не блокирует удаление: ключ читался битым окружением,
// а не битым содержимым; удаляемое значение уже недоступно.
export function removeStorageValue(key: string): StorageWriteResult {
  try {
    localStorage.removeItem(key);
    return { ok: true };
  } catch (error) {
    return { ok: false, error };
  }
}
