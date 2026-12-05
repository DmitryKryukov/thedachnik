// Вкладка выборки («План»/«Задачи») персистится как и прочие настройки
// показа: между сессиями пользователь возвращается в привычный режим.
export type SelectionTab = 'scope' | 'tasks';

const SELECTION_TAB_KEY = 'dk_selection_tab';

const isValidSelectionTab = (value: string): value is SelectionTab =>
  value === 'scope' || value === 'tasks';

export function loadSelectionTab(): SelectionTab {
  try {
    const value = localStorage.getItem(SELECTION_TAB_KEY);
    if (value && isValidSelectionTab(value)) return value;
  } catch (error) {
    console.error('Ошибка чтения вкладки выборки из localStorage:', error);
  }
  return 'scope';
}

export function saveSelectionTab(tab: SelectionTab): void {
  try {
    localStorage.setItem(SELECTION_TAB_KEY, tab);
  } catch (error) {
    console.error('Ошибка сохранения вкладки выборки в localStorage:', error);
  }
}
