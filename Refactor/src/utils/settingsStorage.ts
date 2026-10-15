export const MARK_COPY_ON_DUPLICATE_STORAGE_KEY = 'dk_mark_copy_on_duplicate';

export function loadMarkCopyOnDuplicate(): boolean {
  try {
    const value = localStorage.getItem(MARK_COPY_ON_DUPLICATE_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «копия» при дублировании из localStorage:', error);
  }

  return true;
}

export function saveMarkCopyOnDuplicate(value: boolean): void {
  try {
    localStorage.setItem(MARK_COPY_ON_DUPLICATE_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «копия» при дублировании в localStorage:', error);
  }
}