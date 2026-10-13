export const DELETE_TASKS_WITH_TRACK_STORAGE_KEY = 'dk_delete_tasks_with_track';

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
