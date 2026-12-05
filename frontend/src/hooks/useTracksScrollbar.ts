import { useCallback, useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';

// Задержка, после которой ползунок исчезает, когда лента перестаёт
// скроллиться (если на неё не наведён курсор).
const FADE_DELAY_MS = 600;

// Минимальная ширина ползунка, чтобы он не превращался в точку на очень
// широкой ленте.
const MIN_THUMB_WIDTH_PX = 32;

// Наложенный индикатор горизонтального скролла ленты треков. Нативный
// скроллбар скрыт: он занимал место в скроллере, и высота треков
// «прыгала» при появлении и пропадании переполнения. Вместо него
// поверх нижнего края колонок рисуется тонкий ползунок, который не
// сдвигает содержимое: показывается, пока лента скроллится, и при
// наведении на неё; кликабельности у ползунка нет — перенос ленты
// выполняет граб-скролл, а колесо и драг остаются нативными.
export function useTracksScrollbar(
  scrollerRef: RefObject<HTMLDivElement | null>,
) {
  const thumbRef = useRef<HTMLDivElement>(null);
  const [visible, setVisible] = useState(false);
  // Состояние видимости живёт в рефе: события скролла приходят чаще,
  // чем React успевает коммитить, а решение «виден ли ползунок» зависит
  // от трёх флагов сразу (переполнение / ховер / активный скролл).
  const stateRef = useRef({ scrollable: false, hovered: false, active: false });
  const fadeTimerRef = useRef<number | undefined>(undefined);

  // Геометрия ползунка от текущего переполнения: ширина — доля видимой
  // части ленты, смещение — пропорция скролла (transform, без reflow).
  const sync = useCallback(() => {
    const scroller = scrollerRef.current;
    const thumb = thumbRef.current;
    if (!scroller || !thumb) return;
    const st = stateRef.current;
    st.scrollable = scroller.scrollWidth > scroller.clientWidth;
    if (st.scrollable) {
      const barWidth = scroller.clientWidth;
      const thumbWidth = Math.max(
        MIN_THUMB_WIDTH_PX,
        Math.round((scroller.clientWidth / scroller.scrollWidth) * barWidth),
      );
      const maxScroll = scroller.scrollWidth - scroller.clientWidth;
      const maxOffset = barWidth - thumbWidth;
      const offset = maxScroll > 0 ? (scroller.scrollLeft / maxScroll) * maxOffset : 0;
      thumb.style.width = `${thumbWidth}px`;
      thumb.style.transform = `translateX(${offset}px)`;
    }
    setVisible(st.scrollable && (st.hovered || st.active));
  }, [scrollerRef]);

  // Активный скролл: ползунок показывается и гаснет с задержкой.
  const armFade = useCallback(() => {
    const st = stateRef.current;
    st.active = true;
    window.clearTimeout(fadeTimerRef.current);
    fadeTimerRef.current = window.setTimeout(() => {
      st.active = false;
      setVisible(st.scrollable && (st.hovered || st.active));
    }, FADE_DELAY_MS);
  }, []);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const st = stateRef.current;
    const handleScroll = () => {
      sync();
      armFade();
    };
    const handleMouseEnter = () => {
      st.hovered = true;
      sync();
    };
    const handleMouseLeave = () => {
      st.hovered = false;
      sync();
    };
    sync();
    scroller.addEventListener('scroll', handleScroll, { passive: true });
    scroller.addEventListener('mouseenter', handleMouseEnter);
    scroller.addEventListener('mouseleave', handleMouseLeave);
    // Переполнение появляется и пропадает от ширины окна и числа колонок —
    // наблюдатель пересчитывает ползунок без привязки к событиям скролла.
    const observer = new ResizeObserver(() => sync());
    observer.observe(scroller);
    const tracks = scroller.firstElementChild;
    if (tracks) observer.observe(tracks);
    return () => {
      scroller.removeEventListener('scroll', handleScroll);
      scroller.removeEventListener('mouseenter', handleMouseEnter);
      scroller.removeEventListener('mouseleave', handleMouseLeave);
      observer.disconnect();
      window.clearTimeout(fadeTimerRef.current);
    };
  }, [scrollerRef, sync, armFade]);

  return { thumbRef, visible };
}
