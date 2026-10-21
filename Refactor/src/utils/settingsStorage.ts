export const MARK_COPY_ON_DUPLICATE_STORAGE_KEY = 'dk_mark_copy_on_duplicate';
export const SAVE_TASK_DRAFT_ON_CLOSE_STORAGE_KEY = 'dk_save_task_draft_on_close';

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

export function loadSaveTaskDraftOnClose(): boolean {
  try {
    const value = localStorage.getItem(SAVE_TASK_DRAFT_ON_CLOSE_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «сохранять задачу при закрытии» из localStorage:', error);
  }

  return true;
}

export function saveSaveTaskDraftOnClose(value: boolean): void {
  try {
    localStorage.setItem(SAVE_TASK_DRAFT_ON_CLOSE_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «сохранять задачу при закрытии» в localStorage:', error);
  }
}

export const HOTKEYS_ENABLED_STORAGE_KEY = 'dk_hotkeys_enabled';

export function loadHotkeysEnabled(): boolean {
  try {
    const value = localStorage.getItem(HOTKEYS_ENABLED_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «включить горячие клавиши» из localStorage:', error);
  }

  return true;
}

export function saveHotkeysEnabled(value: boolean): void {
  try {
    localStorage.setItem(HOTKEYS_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «включить горячие клавиши» в localStorage:', error);
  }
}

export const MOTION_ENABLED_STORAGE_KEY = 'dk_motion_enabled';

export function loadMotionEnabled(): boolean {
  try {
    const value = localStorage.getItem(MOTION_ENABLED_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «анимация интерфейса» из localStorage:', error);
  }

  return true;
}

export function saveMotionEnabled(value: boolean): void {
  try {
    localStorage.setItem(MOTION_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «анимация интерфейса» в localStorage:', error);
  }
}

export const ALT_DUPLICATE_ENABLED_STORAGE_KEY = 'dk_alt_duplicate_enabled';

export function loadAltDuplicateEnabled(): boolean {
  try {
    const value = localStorage.getItem(ALT_DUPLICATE_ENABLED_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «дублировать с зажатым альтом» из localStorage:', error);
  }

  return true;
}

export function saveAltDuplicateEnabled(value: boolean): void {
  try {
    localStorage.setItem(ALT_DUPLICATE_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «дублировать с зажатым альтом» в localStorage:', error);
  }
}

export const SHIFT_MERGE_ENABLED_STORAGE_KEY = 'dk_shift_merge_enabled';

export function loadShiftMergeEnabled(): boolean {
  try {
    const value = localStorage.getItem(SHIFT_MERGE_ENABLED_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «объединять с зажатым шифтом» из localStorage:', error);
  }

  return true;
}

export function saveShiftMergeEnabled(value: boolean): void {
  try {
    localStorage.setItem(SHIFT_MERGE_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «объединять с зажатым шифтом» в localStorage:', error);
  }
}