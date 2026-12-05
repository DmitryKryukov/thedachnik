import type { KeyboardEvent as ReactKeyboardEvent } from 'react';
import { useCallback, useEffect, useRef } from 'react';
import { isTopModal } from '../components/ModalShell/modalLayers';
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

interface FormShortcuts {
  ref: (element: HTMLFormElement | null) => void;
  onKeyDown: (event: ReactKeyboardEvent<HTMLFormElement>) => void;
}

// Единые хоткеи форм модалок: Shift+S — сохранить и закрыть (символ в
// текстовом поле), Cmd/Ctrl+Shift+S — сохранить без закрытия. Обработчик
// формы ловит нажатия от её контролов; документный слушатель дотягивает те же
// правила до фокуса вне формы, но внутри верхней модалки (шапка, обёртка) —
// чтобы хоткей не «чувствовал», куда именно кликнули. Нажатие разбирает ровно
// один уровень: внутри формы всё делает onKeyDown формы.
export function useFormShortcuts(onSave: () => void, onSaveKeepOpen?: () => void): FormShortcuts {
  const { hotkeysEnabled } = useHotkeys();
  const formRef = useRef<HTMLFormElement | null>(null);
  const saveRef = useRef(onSave);
  saveRef.current = onSave;
  const saveKeepOpenRef = useRef(onSaveKeepOpen);
  saveKeepOpenRef.current = onSaveKeepOpen;

  const run = useCallback((event: KeyboardEvent, saveKeepOpen: boolean) => {
    event.preventDefault();
    if (saveKeepOpen) saveKeepOpenRef.current?.();
    else saveRef.current();
  }, []);

  // Разбор Shift+S / Cmd+Shift+S по общим правилам (см. docs/HOT-KEYS.md).
  const handle = useCallback((event: KeyboardEvent): void => {
    if (event.defaultPrevented || event.isComposing || event.keyCode === 229) return;
    const isCommand = event.metaKey || event.ctrlKey;
    if (isCommand && event.shiftKey && event.code === 'KeyS') {
      run(event, true);
      return;
    }
    // Save and close (Shift+S).
    if (event.shiftKey && event.code === 'KeyS') {
      // В текстовом поле Shift+S — ввод символа («S» / «Ы» на физической
      // клавише S в зависимости от раскладки), а не сохранение: печатать
      // заглавные эти буквы иначе невозможно. Сохранение срабатывает,
      // только когда фокус ни в одном поле ввода.
      if (isTextEntry(event.target)) return;
      run(event, false);
    }
  }, [run]);

  useEffect(() => {
    if (!hotkeysEnabled) return;
    const handleDocumentKeyDown = (event: KeyboardEvent) => {
      const form = formRef.current;
      if (!form?.isConnected) return;
      // События внутри формы разбирает её onKeyDown — без двойного сохранения.
      if (form.contains(event.target as Node)) return;
      if (!isTopModal(form.closest<HTMLElement>('[data-modal-layer]'))) return;
      handle(event);
    };
    document.addEventListener('keydown', handleDocumentKeyDown);
    return () => document.removeEventListener('keydown', handleDocumentKeyDown);
  }, [handle, hotkeysEnabled]);

  const ref = useCallback((element: HTMLFormElement | null) => {
    formRef.current = element;
  }, []);

  const onKeyDown = (event: ReactKeyboardEvent<HTMLFormElement>) => {
    if (event.nativeEvent.isComposing || event.keyCode === 229) return;
    const isCommand = event.metaKey || event.ctrlKey;

    if (hotkeysEnabled && event.shiftKey && event.code === 'KeyS') {
      handle(event.nativeEvent);
      return;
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

  return { ref, onKeyDown };
}
