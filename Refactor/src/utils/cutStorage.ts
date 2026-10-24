import { TASK_CUTS, TaskCut } from '../types/task';

export const CUT_STORAGE_KEY = 'dk_cut';

function isValidTaskCut(value: string): value is TaskCut {
  return (TASK_CUTS as readonly string[]).includes(value);
}

export function loadTaskCut(): TaskCut {
  try {
    const value = localStorage.getItem(CUT_STORAGE_KEY);
    if (value && isValidTaskCut(value)) {
      return value;
    }
  } catch (error) {
    console.error('Ошибка чтения разреза из localStorage:', error);
  }

  return 'track';
}

export function saveTaskCut(cut: TaskCut): void {
  try {
    localStorage.setItem(CUT_STORAGE_KEY, cut);
  } catch (error) {
    console.error('Ошибка сохранения разреза в localStorage:', error);
  }
}

// Свитч «Скрыть выполненные» рядом с чипами разрезов: вид шапки, как и
// разрез, персистится между сессиями. Включён — задачи с галочкой
// (статус Closed) скрыты во всех разрезах.
const HIDE_COMPLETED_STORAGE_KEY = 'dk_hide_completed';

export function loadHideCompleted(): boolean {
  try {
    return localStorage.getItem(HIDE_COMPLETED_STORAGE_KEY) === 'true';
  } catch (error) {
    console.error('Ошибка чтения свитча выполненных из localStorage:', error);
    return false;
  }
}

export function saveHideCompleted(value: boolean): void {
  try {
    localStorage.setItem(HIDE_COMPLETED_STORAGE_KEY, String(value));
  } catch (error) {
    console.error('Ошибка сохранения свитча выполненных в localStorage:', error);
  }
}
