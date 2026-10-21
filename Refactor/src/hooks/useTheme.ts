import { useCallback, useEffect, useRef, useState } from 'react';
import { ThemeMode } from '../types/theme';
import { loadTheme, saveTheme } from '../utils/themeStorage';

export function useTheme() {
  const [theme, setThemeState] = useState<ThemeMode>(() => loadTheme());
  const themeRef = useRef(theme);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', theme);
    }
  }, [theme]);

  const setTheme = useCallback((next: ThemeMode) => {
    if (next === themeRef.current) {
      setThemeState(next);
      return;
    }

    // Смена темы в обход анимаций: цвета должны переключиться мгновенно, без
    // транзишинов. На время смены на <html> вешается data-reduce-motion
    // (техническое отключение) — свитч «Анимация интерфейса» не трогаем, он
    // остаётся в своём положении и после смены всё возвращается как было.
    const root = document.documentElement;
    const motionEnabled = !root.hasAttribute('data-reduce-motion');

    if (motionEnabled) {
      root.setAttribute('data-reduce-motion', '');
    }

    themeRef.current = next;
    setThemeState(next);
    saveTheme(next);

    // Применяем data-theme синхронно, пока редьюс-моушн активен, чтобы браузер
    // просчитал новые цвета за один проход без transition. Затем, после
    // отрисовки кадра, возвращаем анимации.
    if (next === 'system') {
      root.removeAttribute('data-theme');
    } else {
      root.setAttribute('data-theme', next);
    }

    if (motionEnabled) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => root.removeAttribute('data-reduce-motion'));
      });
    }
  }, []);

  return { theme, setTheme };
}