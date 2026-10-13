import { useCallback, useEffect, useState } from 'react';
import { ThemeMode } from '../types/theme';
import { loadTheme, saveTheme } from '../utils/themeStorage';

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(() => loadTheme());

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    saveTheme(next);
  }, []);

  return { theme, setTheme };
}