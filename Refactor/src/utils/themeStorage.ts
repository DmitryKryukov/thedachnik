import { ThemeMode } from '../types/theme';

export const THEME_STORAGE_KEY = 'dk_theme';

export function loadTheme(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    if (value === 'light' || value === 'dark') {
      return value;
    }
  } catch (error) {
    console.error('Ошибка чтения темы из localStorage:', error);
  }

  return 'system';
}

export function saveTheme(theme: ThemeMode): void {
  try {
    localStorage.setItem(THEME_STORAGE_KEY, theme);
  } catch (error) {
    console.error('Ошибка сохранения темы в localStorage:', error);
  }
}