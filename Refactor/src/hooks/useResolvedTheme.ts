import { useEffect, useState } from 'react';
import { useTheme } from './useTheme';

const DARK_QUERY = '(prefers-color-scheme: dark)';

export function useResolvedTheme(): 'light' | 'dark' {
  const { theme } = useTheme();
  const [isDarkSystem, setIsDarkSystem] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia(DARK_QUERY).matches
      : false,
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia(DARK_QUERY);
    const handleChange = (event: MediaQueryListEvent) =>
      setIsDarkSystem(event.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  if (theme === 'system') {
    return isDarkSystem ? 'dark' : 'light';
  }
  return theme;
}