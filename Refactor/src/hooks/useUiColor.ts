import { useCallback, useEffect, useRef, useState } from 'react';
import { UiColor } from '../types/uiColor';
import { setFavicon } from '../utils/favicon';
import { loadUiColor, saveUiColor } from '../utils/uiColorStorage';

// Цвет интерфейса (модалка «Управление аккаунтом»): значение применяется
// сразу при выборе и хранится в localStorage. На <html> ставится атрибут
// data-ui-color — ремап-блоки в _variables.scss перекрашивают акцентные
// поверхности (кнопки, свитчи, чекбоксы, ссылки в код-блоке, подложку
// аватара). Отсутствие атрибута эквивалентно зелёному — дефолтному акценту.
// Вместе с цветом перекрашивается и фавикон вкладки.
export function useUiColor() {
  const [uiColor, setUiColorState] = useState<UiColor>(() => loadUiColor());
  const uiColorRef = useRef(uiColor);

  useEffect(() => {
    document.documentElement.setAttribute('data-ui-color', uiColor);
    setFavicon(uiColor);
  }, [uiColor]);

  const setUiColor = useCallback((next: UiColor) => {
    if (next === uiColorRef.current) {
      setUiColorState(next);
      return;
    }

    // Смена цвета в обход анимаций: акцентные поверхности должны
    // переключиться мгновенно, без транзишинов. На <html> на время вешается
    // data-reduce-motion (техническое отключение) — свитч «Анимация
    // интерфейса» не трогаем.
    const root = document.documentElement;
    const motionEnabled = !root.hasAttribute('data-reduce-motion');

    if (motionEnabled) {
      root.setAttribute('data-reduce-motion', '');
    }

    uiColorRef.current = next;
    setUiColorState(next);
    saveUiColor(next);
    root.setAttribute('data-ui-color', next);

    if (motionEnabled) {
      requestAnimationFrame(() => {
        requestAnimationFrame(() => root.removeAttribute('data-reduce-motion'));
      });
    }
  }, []);

  return { uiColor, setUiColor };
}
