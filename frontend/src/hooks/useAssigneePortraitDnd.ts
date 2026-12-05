import { useEffect } from 'react';
import type { RefObject } from 'react';
import { fileToAvatarDataUrl } from '../utils/assigneeAvatars';

// Драг файла с картинкой в любое место окна браузера, пока открыта
// модалка исполнителя, молча заполняет загрузчик портрета: картинка
// заменяет текущий выбор (программный клик по скрытому file-input —
// тот же путь чтения, что у кнопок). Реагируем только на image-файлы,
// остальное оставляем браузеру; preventDefault гасит нативное открытие
// картинки на вкладке.
export function useAssigneePortraitDnd(
  active: boolean,
  inputRef: RefObject<HTMLInputElement | null>,
  onAvatar: (dataUrl: string) => void,
) {
  useEffect(() => {
    if (!active) return;
    const isImageDrag = (event: DragEvent) =>
      Array.from(event.dataTransfer?.items ?? [])
        .some((item) => item.kind === 'file' && item.type.startsWith('image/'));
    const handleOver = (event: DragEvent) => {
      if (!isImageDrag(event)) return;
      event.preventDefault();
      if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
    };
    const handleDrop = (event: DragEvent) => {
      if (!isImageDrag(event)) return;
      event.preventDefault();
      const file = Array.from(event.dataTransfer?.files ?? [])
        .find((item) => item.type.startsWith('image/'));
      if (!file) return;
      // Тот же путь пережатия, что у кнопок загрузчика.
      fileToAvatarDataUrl(file).then(onAvatar).catch(() => undefined);
      // Синхронизируем состояние input с формой: при следующем диалоге
      // тот же файл выбирается заново.
      try {
        const dt = new DataTransfer();
        dt.items.add(file);
        if (inputRef.current) inputRef.current.files = dt.files;
      } catch {
        // DataTransfer недоступен — не мешаем: портрет уже прочитан.
      }
    };
    window.addEventListener('dragover', handleOver);
    window.addEventListener('drop', handleDrop);
    return () => {
      window.removeEventListener('dragover', handleOver);
      window.removeEventListener('drop', handleDrop);
    };
  }, [active, inputRef, onAvatar]);
}
