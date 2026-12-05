import type { KeyboardEvent } from 'react';
import { useHotkeys } from './useHotkeys';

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
