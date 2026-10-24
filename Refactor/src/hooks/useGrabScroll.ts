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

const RUBBER_SCALE = 120;
const MOMENTUM_MIN_VELOCITY = 0.05;
const MOMENTUM_FRICTION = 0.0035;

// Резиновое растяжение за краем: сопротивление растёт с глубиной, поэтому
// контент уезжает за границу всё меньше (максимум ~RUBBER_SCALE px).
function rubberOvershoot(amount: number): number {
  const sign = amount < 0 ? -1 : 1;
  const abs = Math.abs(amount);
  return sign * (1 - Math.exp(-abs / RUBBER_SCALE)) * RUBBER_SCALE;
}

/**
 * Режим «перетаскивания ленты»: если в области есть горизонтальный скролл и
 * зажат Shift, курсор становится grab, а зажатая мышь панорамирует scrollLeft.
 * Поведение нативное: инерция после отпускания и резиновая «растяжка» на краях
 * с пружинным возвратом.
 */
export function useGrabScroll<T extends HTMLElement>(): UseGrabScrollReturn<T> {
  const ref = useRef<T>(null);
  const [hasOverflow, setHasOverflow] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const [isShift, setIsShift] = useState(false);

  const shiftRef = useRef(false);
  const draggingRef = useRef(false);
  const startXRef = useRef(0);
  const startScrollRef = useRef(0);
  const lastXRef = useRef(0);
  const lastTimeRef = useRef(0);
  const velocityRef = useRef(0);
  const offsetRef = useRef(0);
  const animRef = useRef<number | undefined>(undefined);

  const isGrabMode = isShift && hasOverflow;

  const getElement = () => ref.current;
  const getInner = () =>
    (getElement()?.querySelector<HTMLElement>('.tracks') ?? null);

  const applyState = (scrollLeft: number, offset: number) => {
    const el = getElement();
    if (!el) return;
    el.scrollLeft = scrollLeft;
    const inner = getInner();
    if (inner) {
      inner.style.transform = offset !== 0 ? `translateX(${offset}px)` : '';
    }
  };

  const cancelAnimation = () => {
    if (animRef.current !== undefined) {
      cancelAnimationFrame(animRef.current);
      animRef.current = undefined;
    }
  };

  const clearRubber = () => {
    const el = getElement();
    if (el) applyState(el.scrollLeft, 0);
  };

  const startSpringBack = (from?: number) => {
    cancelAnimation();
    const el = getElement();
    if (!el) return;
    const startOffset = from ?? offsetRef.current;
    const duration = 400;
    const startTime = performance.now();

    const step = (now: number) => {
      const t = Math.min((now - startTime) / duration, 1);
      const eased = 1 - Math.pow(1 - t, 5);
      const offset = startOffset * (1 - eased);
      offsetRef.current = offset;
      applyState(el.scrollLeft, offset);
      if (t < 1) {
        animRef.current = requestAnimationFrame(step);
      } else {
        offsetRef.current = 0;
        applyState(el.scrollLeft, 0);
        animRef.current = undefined;
      }
    };
    animRef.current = requestAnimationFrame(step);
  };

  const startMomentum = (velocity: number) => {
    cancelAnimation();
    const el = getElement();
    if (!el) return;
    let velo = velocity;
    let previous = performance.now();

    const step = (now: number) => {
      const dt = Math.min(now - previous, 32);
      previous = now;
      const max = el.scrollWidth - el.clientWidth;
      const next = el.scrollLeft + velo * dt;
      if (next < 0 || next > max) {
        const edge = next < 0 ? 0 : max;
        el.scrollLeft = edge;
        const overshoot =
          Math.min(Math.abs(velo) * 45, RUBBER_SCALE) * (next < 0 ? -1 : 1);
        offsetRef.current = -rubberOvershoot(overshoot);
        applyState(edge, offsetRef.current);
        startSpringBack();
        return;
      }
      el.scrollLeft = next;
      velo *= Math.exp(-MOMENTUM_FRICTION * dt);
      if (Math.abs(velo) < MOMENTUM_MIN_VELOCITY) {
        animRef.current = undefined;
        return;
      }
      animRef.current = requestAnimationFrame(step);
    };
    animRef.current = requestAnimationFrame(step);
  };

  useEffect(() => {
    const element = ref.current;
    if (!element) return;

    const updateHasOverflow = () =>
      setHasOverflow(element.scrollWidth > element.clientWidth);
    updateHasOverflow();

    const observer = new ResizeObserver(updateHasOverflow);
    observer.observe(element);
    // Adding/removing columns changes scrollWidth without resizing the
    // viewport-sized scroller itself.
    const inner = getInner();
    if (inner) observer.observe(inner);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const reset = () => {
      shiftRef.current = false;
      draggingRef.current = false;
      setIsShift(false);
      setIsDragging(false);
      cancelAnimation();
      clearRubber();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Shift' && !shiftRef.current) {
        shiftRef.current = true;
        setIsShift(true);
      }
    };
    const handleKeyUp = (event: KeyboardEvent) => {
      if (event.key === 'Shift' && shiftRef.current) {
        reset();
      }
    };
    // Нативный диалог (например, системный файловый пикер) перехватывает
    // keyup зажатого Shift, когда окно теряет фокус. Из-за этого режим
    // перетаскивания остаётся «залипшим» после возврата в приложение.
    // Сбрасываем состояние по blur: снятие Shift во внешнем диалоге — это
    // всё равно отпускание клавиши.
    const handleBlur = () => reset();
    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleBlur);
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
      const now = performance.now();
      const dx = event.clientX - lastXRef.current;
      const dt = now - lastTimeRef.current;
      if (dt > 0) {
        const instant = -dx / dt;
        velocityRef.current =
          velocityRef.current === 0
            ? instant
            : velocityRef.current * 0.8 + instant * 0.2;
      }
      lastXRef.current = event.clientX;
      lastTimeRef.current = now;

      const target = startScrollRef.current - (event.clientX - startXRef.current);
      const max = element.scrollWidth - element.clientWidth;
      let scrollLeft: number;
      let offset: number;
      if (target <= 0) {
        scrollLeft = 0;
        offset = -rubberOvershoot(target);
      } else if (target >= max) {
        scrollLeft = max;
        offset = -rubberOvershoot(target - max);
      } else {
        scrollLeft = target;
        offset = 0;
      }
      offsetRef.current = offset;
      applyState(scrollLeft, offset);
    };

    const handleUp = () => {
      draggingRef.current = false;
      setIsDragging(false);
      const velocity = velocityRef.current;
      velocityRef.current = 0;
      if (Math.abs(velocity) > MOMENTUM_MIN_VELOCITY) {
        startMomentum(velocity);
      } else if (Math.abs(offsetRef.current) > 0.5) {
        startSpringBack();
      } else {
        clearRubber();
      }
    };

    document.addEventListener('pointermove', handleMove);
    document.addEventListener('pointerup', handleUp);
    document.addEventListener('pointercancel', handleUp);
    return () => {
      document.removeEventListener('pointermove', handleMove);
      document.removeEventListener('pointerup', handleUp);
      document.removeEventListener('pointercancel', handleUp);
    };
  }, [isDragging]);

  const onPointerDown = (event: ReactPointerEvent<T>) => {
    // Alt+Shift — жест дубля-ярлыка колонки: панорамирование уступает ему,
    // иначе на переполненной ленте зажатый Shift всегда перехватывал бы
    // нажатие и колонку нельзя было бы перетащить.
    if (!shiftRef.current || event.altKey || event.button !== 0) return;
    const element = ref.current;
    if (!element || element.scrollWidth <= element.clientWidth) return;

    cancelAnimation();
    clearRubber();
    draggingRef.current = true;
    startXRef.current = event.clientX;
    lastXRef.current = event.clientX;
    lastTimeRef.current = performance.now();
    startScrollRef.current = element.scrollLeft;
    velocityRef.current = 0;
    offsetRef.current = 0;
    setIsDragging(true);
    event.preventDefault();
  };

  const onPointerCancel = () => {
    draggingRef.current = false;
    setIsDragging(false);
    cancelAnimation();
    clearRubber();
  };

  useEffect(
    () => () => {
      cancelAnimation();
      const inner = getInner();
      if (inner) inner.style.transform = '';
    },
    [],
  );

  return {
    ref,
    // Pointer handlers may run before ResizeObserver/React have committed the
    // latest overflow state. Read the live dimensions so pan and task drag
    // cannot both start for the same Shift+pointerdown.
    get isGrabMode() {
      const element = ref.current;
      return shiftRef.current && !!element && element.scrollWidth > element.clientWidth;
    },
    isGrabbing: isDragging,
    onPointerDown,
    onPointerCancel,
  };
}
