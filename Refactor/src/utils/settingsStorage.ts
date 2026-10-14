export const DELETE_TASKS_WITH_TRACK_STORAGE_KEY = 'dk_delete_tasks_with_track';
export const MARK_COPY_ON_DUPLICATE_STORAGE_KEY = 'dk_mark_copy_on_duplicate';

export function loadDeleteTasksWithTrack(): boolean {
  try {
    const value = localStorage.getItem(DELETE_TASKS_WITH_TRACK_STORAGE_KEY);
    if (value === 'true') return true;
    if (value === 'false') return false;
  } catch (error) {
    console.error('Ошибка чтения настройки удаления задач из localStorage:', error);
  }

  return true;
}

export function saveDeleteTasksWithTrack(value: boolean): void {
  try {
    localStorage.setItem(DELETE_TASKS_WITH_TRACK_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения настройки удаления задач в localStorage:', error);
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
