import { RefObject, useEffect, useState } from 'react';

export interface FooterFadeState {
  // Контент реально переполняет скролл-контейнер .modal-content — показываем
  // градиентный фейд над футером. Иначе фейд не нужен: под футер ничего не
  // заходит, и оверлей «на пустом месте» выглядит мусором.
  needsFade: boolean;
  // Под футером скрыто ещё больше RED_FADE_THRESHOLD пикселей контента (до низа
  // осталось > порога) — фейд «высокий» (48px), подсвечивая, что снизу есть ещё
  // много контента. У нижней границы (≤ порога) фейд сжимается до 8px.
  isTall: boolean;
}

// Порог, после которого фейд остаётся высоким: сколько контента ещё
// скрыто под футером, чтобы считать его «существенным».
const RED_FADE_THRESHOLD = 40;
// Небольшой гистерезис: высота меняется на 16px позже, чем порог, чтобы на
// границе фейд не мигал при микроподскролле. До низа осталось меньше
// (RED_FADE_THRESHOLD - 16) — фейд сжимается.
const RED_FADE_HYSTERESIS = 16;


export function useFooterFade(wrapperRef: RefObject<HTMLElement>, open: boolean): FooterFadeState {
  const [needsFade, setNeedsFade] = useState(false);
  const [isTall, setIsTall] = useState(false);

  useEffect(() => {
    if (!open) {
      setNeedsFade(false);
      setIsTall(false);
      return;
    }
    const content = wrapperRef.current?.querySelector<HTMLElement>('.modal-content');
    if (!content) {
      setNeedsFade(false);
      setIsTall(false);
      return;
    }
    const update = () => {
      const remaining = content.scrollHeight - content.scrollTop - content.clientHeight;
      setNeedsFade(content.scrollHeight > content.clientHeight);
      setIsTall(remaining > RED_FADE_THRESHOLD - RED_FADE_HYSTERESIS);
    };
    update();
    content.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      content.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [open, wrapperRef]);

  return { needsFade, isTall };
}