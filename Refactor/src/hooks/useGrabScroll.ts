import {
  PointerEvent as ReactPointerEvent,
  RefObject,
  useEffect,
  useRef,
  useState,
} from 'react';

interface UseGrabScrollReturn<T extends HTMLElement> {
  ref: RefObject<T>;
  isGrabMode: boolean;
  isGrabbing: boolean;
  onPointerDown: (event: ReactPointerEvent<T>) => void;
  onPointerCancel: (event: ReactPointerEvent<T>) => void;
}

/**
 * Режим «перетаскивания ленты»: если в области есть горизонтальный скролл и
 * зажат Shift, курсор становится grab, а зажатая мышь панорамирует scrollLeft.
 */
export function useGrabScroll<T extends HTMLElement>(): UseGrabScrollReturn<T> {
  const ref = useRef<T>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isShift, setIsShift] = useState(false);

  const shiftRef = useRef(false);
  const draggingRef = useRef(false);
  const startXFRef = useRef(0);
  const startScrollRef = useRef(0);
  const lastXFRef = useRef(0);
  const rafRef = useRef<number | undefined>(undefined);

  const isGrabMode = isShift && hasOverflow;

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const updateHasOverflow = () =>
      setHasOverflow(element.scrollWidth > element.clientWidth);
    updateHasOverflow();

    const observer = new ResizeObserver(updateHasOverflow);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift' && !shiftRef.current) {
        shiftRef.current = true;
        setIsShift(true);
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift' && shiftRef.current) {
        shiftRef.current = false;
        draggingRef.current = false;
        setIsShift(false);
        setIsDragging(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
    };
  }, []);

  // Пока зажат Shift (режим перетаскивания ленты), гасим любые клики по
  // задачам/трекам, чтобы не открывались модалки редактирования.
  useEffect(() => {
    if (!isGrabMode) return;
    const suppressClick = (event: globalThis.MouseEvent) => {
      event.preventDefault();
      event.stopPropagation();
    };
    document.addEventListener('click', suppressClick, true);
    return () => document.removeEventListener('click', suppressClick, true);
  }, [isGrabMode]);

  useEffect(() => {
    const element = ref.current;
    if (!element || !isDragging) return;

    const handleMove = (event: globalThis.PointerEvent) => {
      event.preventDefault();
      lastXFRef.current = event.clientX;
      if (rafRef.current === undefined) {
        rafRef.current = requestAnimationFrame(() => {
          const el = ref.current;
          if (el) {
            el.scrollLeft =
              startScrollRef.current - (lastXFRef.current - startXFRef.current);
          }
          rafRef.current = undefined;
        });
      }
    };

    const handleUp = () => {
      draggingRef.current = false;
      setIsDragging(false);
    };

    document.addEventListener('pointermove', handleMove);
    document.addEventListener('pointerup', handleUp);
    document.addEventListener('pointercancel', handleUp);
    return () => {
      document.removeEventListener('pointermove', handleMove);
      document.removeEventListener('pointerup', handleUp);
      document.removeEventListener('pointercancel', handleUp);
      if (rafRef.current !== undefined) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = undefined;
      }
    };
  }, [isDragging]);

  const onPointerDown = (event: ReactPointerEvent<T>) => {
    if (!shiftRef.current || event.button !== 0) return;
    const element = ref.current;
    if (!element || element.scrollWidth <= element.clientWidth) return;

    draggingRef.current = true;
    startXFRef.current = event.clientX;
    lastXFRef.current = event.clientX;
    startScrollRef.current = element.scrollLeft;
    setIsDragging(true);
    event.preventDefault();
  };

  const onPointerCancel = () => {
    draggingRef.current = false;
    setIsDragging(false);
  };

  return {
    ref,
    isGrabMode,
    isGrabbing: isDragging,
    onPointerDown,
    onPointerCancel,
  };
}