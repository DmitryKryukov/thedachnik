import type { KeyboardEvent } from 'react';
import { useHotkeys } from './useHotkeys';

// Текстовые точки ввода: INPUT (кроме служебных кнопок), TEXTAREA и
// contenteditable. Для них Shift+S — это ещё и набор символа.
export function isTextEntry(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target.tagName === 'TEXTAREA') return true;
  return target.tagName === 'INPUT'
    && !['button', 'submit', 'reset', 'checkbox', 'radio'].includes((target as HTMLInputElement).type);
}

export function useFormShortcuts(onSave: () => void, onSaveKeepOpen?: () => void) {
  const { hotkeysEnabled } = useHotkeys();

  return (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const isCommand = event.metaKey || event.ctrlKey;

    if (hotkeysEnabled) {
      // Save without closing (Cmd/Ctrl+Shift+S).
      if (isCommand && event.shiftKey && event.code === 'KeyS') {
        event.preventDefault();
        onSaveKeepOpen?.();
        return;
      }

      // Save and close (Shift+S).
      if (event.shiftKey && event.code === 'KeyS') {
        // В текстовом поле Shift+S — ввод символа («S» / «Ы» на физической
        // клавише S в зависимости от раскладки), а не сохранение: печатать
        // заглавные эти буквы иначе невозможно. Сохранение срабатывает,
        // только когда фокус ни в одном поле ввода.
        if (isTextEntry(event.target)) return;
        event.preventDefault();
        onSave();
        return;
      }
    }

    // Cmd/Ctrl+S не должен открывать диалог сохранения страницы браузером.
    if (isCommand && event.code === 'KeyS') {
      event.preventDefault();
      return;
    }

    // Обычный Enter не отправляет форму: сабмит только по Shift+S / Cmd+Shift+S.
    if (event.key !== 'Enter') return;
    const target = event.target as HTMLElement;
    if (target.tagName === 'TEXTAREA') return;
    if (target.isContentEditable) return;
    // Preserve native Enter activation of buttons, links and custom controls.
    // Only a single-line input should be prevented from implicitly submitting.
    if (target.tagName === 'INPUT' && !['button', 'submit', 'reset', 'checkbox', 'radio'].includes((target as HTMLInputElement).type)) {
      event.preventDefault();
    }
  };
}
