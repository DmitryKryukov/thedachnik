import { useRef } from 'react';
import type { ChangeEvent, MouseEvent } from 'react';

interface UseCheckboxGroupModifiersOptions {
  // Порядок справочника группы: по нему считаются диапазоны Shift+клика.
  items: readonly string[];
  value: string[];
  onChange: (value: string[]) => void;
}

// Модификаторы клика (Мышь + Клавиатура) для групп чекбоксов. Комбинации
// срабатывают, когда пользователь удерживает клавишу и кликает по чекбоксу:
// - Alt + клик — эксклюзивный выбор (радио-режим): снимает все галочки
//   и ставит только на кликнутый;
// - Alt + Shift + клик — инверсия остальных: кликнутый включается,
//   все остальные галочки переворачиваются;
// - Shift + клик — массовый выбор диапазоном: от последнего чекбокса,
//   кликнутого без модификаторов (якоря), до кликнутого; диапазон получает
//   новое (перевёрнутое) состояние кликнутого, кликнутый становится новым
//   якорем. Без якоря работает как обычный тоггл.
// Модификаторы читаются из события клика (altKey/shiftKey), а не из
// keydown-состояния. Группа отвечает за хранение value.
//
// ВАЖНО: React стреляет onChange нативного чекбокса из самого клика
// (change-tracking для чекбоксов), и preventDefault клика его не отменяет —
// поэтому вся логика галочки (обычный тоггл и модификаторы) живёт в одном
// обработчике onChange: ровно один вызов на клик, без двойной записи.
export function useCheckboxGroupModifiers({
  items,
  value,
  onChange,
}: UseCheckboxGroupModifiersOptions) {
  const anchorRef = useRef<string | null>(null);

  const apply = (altKey: boolean, shiftKey: boolean, name: string) => {
    if (!altKey && !shiftKey) {
      // Обычный тоггл. Порядок результата фиксируем порядком справочника.
      const isChecking = !value.includes(name);
      onChange(
        isChecking
          ? items.filter((item) => value.includes(item) || item === name)
          : value.filter((item) => item !== name),
      );
    } else if (altKey && shiftKey) {
      // Инверсия остальных: кликнутый включён, остальные переворачиваются.
      onChange(items.filter((item) => item === name || !value.includes(item)));
    } else if (altKey) {
      // Эксклюзивный выбор: галочка остаётся только у кликнутого.
      onChange([name]);
    } else {
      // Диапазон: от якоря до кликнутого получает новое состояние кликнутого.
      const anchorIndex = anchorRef.current
        ? items.indexOf(anchorRef.current)
        : -1;
      const clickedIndex = items.indexOf(name);
      const isChecking = !value.includes(name);

      if (anchorIndex === -1 || anchorIndex === clickedIndex) {
        // Якоря ещё нет (или клик в тот же чекбокс) — как обычный тоггл.
        onChange(
          isChecking
            ? items.filter((item) => value.includes(item) || item === name)
            : value.filter((item) => item !== name),
        );
      } else {
        const [from, to] =
          anchorIndex < clickedIndex
            ? [anchorIndex, clickedIndex]
            : [clickedIndex, anchorIndex];
        const isInRange = (item: string) => {
          const index = items.indexOf(item);
          return index !== -1 && index >= from && index <= to;
        };
        onChange(
          isChecking
            ? items.filter((item) => value.includes(item) || isInRange(item))
            : value.filter((item) => !isInRange(item)),
        );
      }
    }

    anchorRef.current = name;
  };

  return {
    // Клик по строке-кнопке пункта: модификаторы обрабатывает хук
    // (preventDefault отменяет выделение текста), обычный клик группа
    // тогглит сама. Возвращает true, если клик обработан модификатором.
    handleOptionClick: (
      event: MouseEvent<HTMLElement>,
      name: string,
    ): boolean => {
      const { altKey, shiftKey } = event;

      if (!altKey && !shiftKey) {
        anchorRef.current = name;
        return false;
      }

      event.preventDefault();
      apply(altKey, shiftKey, name);
      return true;
    },

    // Нативный чекбокс: единственная точка правды — onChange. Модификаторы
    // приходят из nativeEvent (клика, породившего change; Space даёт клик
    // без модификаторов). Мгновенный DOM-тоггл клика перекрывается
    // контролируемым состоянием после onChange.
    handleCheckboxChange: (
      event: ChangeEvent<HTMLInputElement>,
      name: string,
    ): void => {
      const source = event.nativeEvent as Partial<globalThis.MouseEvent>;
      apply(source.altKey === true, source.shiftKey === true, name);
    },
  };
}
