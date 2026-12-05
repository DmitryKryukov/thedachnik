export const MARK_COPY_ON_DUPLICATE_STORAGE_KEY = 'dk_mark_copy_on_duplicate';
export const SAVE_TASK_DRAFT_ON_CLOSE_STORAGE_KEY = 'dk_save_task_draft_on_close';
export const ALWAYS_SHOW_ADD_TASK_STORAGE_KEY = 'dk_always_show_add_task';

export function loadAlwaysShowAddTask(): boolean {
  try {
    const value = localStorage.getItem(ALWAYS_SHOW_ADD_TASK_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «всегда показывать кнопку добавления задач» из localStorage:', error);
  }

  return true;
}

export function saveAlwaysShowAddTask(value: boolean): void {
  try {
    localStorage.setItem(ALWAYS_SHOW_ADD_TASK_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «всегда показывать кнопку добавления задач» в localStorage:', error);
  }
}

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

// Дубль-ярлыки: жест Alt+Shift при перетаскивании колонки копирует
// сущность, а содержимое помечает ярлыками (у тегов — дополнительный
// тег-копия). Жест универсальный для всех разрезов, поэтому настройка
// общая; пока реализован у тегов.
export const SHORTCUT_DUPLICATE_ENABLED_STORAGE_KEY = 'dk_shortcut_duplicate_enabled';

export function loadShortcutDuplicateEnabled(): boolean {
  try {
    const value = localStorage.getItem(SHORTCUT_DUPLICATE_ENABLED_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «ставить ярлыки с зажатым Alt+Shift» из localStorage:', error);
  }

  return true;
}

export function saveShortcutDuplicateEnabled(value: boolean): void {
  try {
    localStorage.setItem(SHORTCUT_DUPLICATE_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «ставить ярлыки с зажатым Alt+Shift» в localStorage:', error);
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

export const CMD_ADD_ENABLED_STORAGE_KEY = 'dk_cmd_add_enabled';

export function loadCmdAddEnabled(): boolean {
  try {
    const value = localStorage.getItem(CMD_ADD_ENABLED_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «добавлять с зажатым командом» из localStorage:', error);
  }

  return true;
}

export function saveCmdAddEnabled(value: boolean): void {
  try {
    localStorage.setItem(CMD_ADD_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «добавлять с зажатым командом» в localStorage:', error);
  }
}

export const SHOW_EMPTY_CUT_SECTIONS_STORAGE_KEY = 'dk_show_empty_cut_sections';

export function loadShowEmptyCutSections(): boolean {
  try {
    const value = localStorage.getItem(SHOW_EMPTY_CUT_SECTIONS_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «показывать пустые треки в разрезах» из localStorage:', error);
  }

  return true;
}

export function saveShowEmptyCutSections(value: boolean): void {
  try {
    localStorage.setItem(SHOW_EMPTY_CUT_SECTIONS_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «показывать пустые треки в разрезах» в localStorage:', error);
  }
}

export const SHOW_SEPARATORS_STORAGE_KEY = 'dk_show_separators';

export function loadShowSeparators(): boolean {
  try {
    const value = localStorage.getItem(SHOW_SEPARATORS_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки «показывать сепараторы» из localStorage:', error);
  }

  return true;
}

export function saveShowSeparators(value: boolean): void {
  try {
    localStorage.setItem(SHOW_SEPARATORS_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «показывать сепараторы» в localStorage:', error);
  }
}

export const NOTIFICATIONS_ENABLED_STORAGE_KEY = 'dk_notifications_enabled';

export function loadNotificationsEnabled(): boolean {
  try {
    return localStorage.getItem(NOTIFICATIONS_ENABLED_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveNotificationsEnabled(value: boolean): void {
  try {
    localStorage.setItem(NOTIFICATIONS_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «уведомления» в localStorage:', error);
  }
}


export const BIG_ASSIGNEE_INDICATORS_STORAGE_KEY = 'dk_big_assignee_indicators';
// Устаревший ключ «мини-индикаторов»: логика была инвертирована, значение
// хранит старый смысл и читается только для миграции.
const LEGACY_MINI_ASSIGNEE_INDICATORS_STORAGE_KEY = 'dk_mini_assignee_indicators';

export function loadBigAssigneeIndicators(): boolean {
  try {
    const value = localStorage.getItem(BIG_ASSIGNEE_INDICATORS_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
    // Миграция со старого смысла: мини был включён → большие выключены.
    const legacy = localStorage.getItem(LEGACY_MINI_ASSIGNEE_INDICATORS_STORAGE_KEY);
    if (legacy === 'true') return false;
    if (legacy === 'false') return true;
  } catch (error) {
    console.error('Ошибка чтения настройки «большие индикаторы исполнителей» из localStorage:', error);
  }

  return true;
}

export function saveBigAssigneeIndicators(value: boolean): void {
  try {
    localStorage.setItem(BIG_ASSIGNEE_INDICATORS_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки «большие индикаторы исполнителей» в localStorage:', error);
  }
}

export const CMD_TOGGLE_EMPTY_CUTS_ENABLED_STORAGE_KEY = 'dk_cmd_toggle_empty_cuts_enabled';

export function loadCmdToggleEmptyCutsEnabled(): boolean {
  try {
    return localStorage.getItem(CMD_TOGGLE_EMPTY_CUTS_ENABLED_STORAGE_KEY) !== 'false';
  } catch {
    return true;
  }
}

export function saveCmdToggleEmptyCutsEnabled(value: boolean): void {
  try {
    localStorage.setItem(CMD_TOGGLE_EMPTY_CUTS_ENABLED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки Cmd-переключения пустых треков:', error);
  }
}
