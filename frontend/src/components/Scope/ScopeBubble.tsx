import { useCallback, useEffect, useRef, type RefObject } from 'react';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';
import { IconScope } from '../Icons';

/**
 * «Пузырь» скоупа (эталон ноябрьской сборки): точка дропа задач в выборку,
 * счётчик состава и превью дропа («Добавить в скоуп» / «Задача уже в
 * скоупе»). Кнопка слегка тянется за курсором во время драга и «вспыхивает»
 * рамкой при принятии/удалении задачи.
 */

export type ScopeBubbleMode = 'idle' | 'drop-new' | 'drop-skip';

interface ScopeBubbleProps {
  mode: ScopeBubbleMode;
  taskCount: number;
  onOpen: () => void;
  /** Текущая позиция курсора драга (ref из useTaskDrag). */
  pointerRef: RefObject<{ x: number; y: number } | null>;
  dragging?: boolean;
  visible?: boolean;
  /** Мгновенный уход без отъезда (выборка закрыта из планирования). */
  instantExit?: boolean;
  /** Тики вспышек: принято/удалено/дрогнул счётчик. */
  acceptTick?: number;
  removeTick?: number;
  wobbleTick?: number;
}

interface BubbleState {
  x: number;
  y: number;
  prox: number;
  scale: number;
  stroke: number;
}

// Геометрия пузыря (числа эталона ноябрьской сборки).
const SHIFT_X = -20;
const SHIFT_Y = -20;
const PROX_TRAVEL = 50;
const PROX_RADIUS = 520;
const LERP = 0.15;
const LERP_EPS = 0.15;
const PROX_SCALE = 0.08;
const STROKE_IDLE = 20;
const STROKE_DROP_NEW = 10;
const STROKE_DROP_NEW_PROX = 30;
const POP_MS = 650;
const WOBBLE_MS = 650;

// Въезд пузыря (e2/Je/… — та же кривая, что в эталоне).
const ENTER_MS = 650;
const ENTER_FROM = { x: 160, y: 160, scale: 0.5 };
const ENTER_SPLIT = 0.55;
const ENTER_SPREAD = 0.04;
const ENTER_SPREAD_SCALE = 0.1;
const ROTATE_FROM = 14;
const ROTATE_TO = -8;
const OPACITY_SPLIT = 0.55;

const reduceMotion = () => document.documentElement.hasAttribute('data-reduce-motion');
const power5Out = (e: number) => 1 - (1 - e) ** 5;
const smootherstep = (e: number) => e * e * e * (e * (e * 6 - 15) + 10);

/** Интерполяция въезда: опережающая точка дальше от итоговой позиции. */
function enterAt(progress: number, state: BubbleState) {
  const over = {
    x: state.x + (state.x - ENTER_FROM.x) * ENTER_SPREAD,
    y: state.y + (state.y - ENTER_FROM.y) * ENTER_SPREAD,
    scale: state.scale + (state.scale - ENTER_FROM.scale) * ENTER_SPREAD_SCALE,
  };
  if (progress <= ENTER_SPLIT) {
    const r = power5Out(progress / ENTER_SPLIT);
    return {
      x: ENTER_FROM.x + (over.x - ENTER_FROM.x) * r,
      y: ENTER_FROM.y + (over.y - ENTER_FROM.y) * r,
      scale: ENTER_FROM.scale + (over.scale - ENTER_FROM.scale) * r,
    };
  }
  const a = smootherstep((progress - ENTER_SPLIT) / (1 - ENTER_SPLIT));
  return {
    x: over.x + (state.x - over.x) * a,
    y: over.y + (state.y - over.y) * a,
    scale: over.scale + (state.scale - over.scale) * a,
  };
}

const enterRotate = (progress: number) =>
  progress <= ENTER_SPLIT
    ? ROTATE_FROM + (ROTATE_TO - ROTATE_FROM) * power5Out(progress / ENTER_SPLIT)
    : ROTATE_TO * (1 - smootherstep((progress - ENTER_SPLIT) / (1 - ENTER_SPLIT)));

const enterOpacity = (progress: number) =>
  progress >= OPACITY_SPLIT ? 1 : power5Out(progress / OPACITY_SPLIT);

export function ScopeBubble({
  mode,
  taskCount,
  onOpen,
  pointerRef,
  dragging = false,
  visible = true,
  instantExit = false,
  acceptTick = 0,
  removeTick = 0,
  wobbleTick = 0,
}: ScopeBubbleProps) {
  const { t } = useTranslation();
  const rotorRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const acceptRef = useRef(acceptTick);
  const removeRef = useRef(removeTick);
  const wobbleRef = useRef(wobbleTick);
  const stateRef = useRef<BubbleState>({ x: SHIFT_X, y: SHIFT_Y, prox: 0, scale: 1, stroke: STROKE_IDLE });
  const enterStartRef = useRef<number | null>(null);
  const enterRafRef = useRef(0);
  const magnetRafRef = useRef(0);

  // Пересборка отрисовки: въезд интерполируется, иначе — базовая позиция.
  const paint = useCallback(() => {
    const rotor = rotorRef.current;
    if (!rotor) return;
    const button = buttonRef.current;
    const state = stateRef.current;
    let x = state.x;
    let y = state.y;
    let scale = state.scale;
    let entering = false;
    const start = enterStartRef.current;
    if (start !== null && !reduceMotion()) {
      const progress = Math.min(1, (performance.now() - start) / ENTER_MS);
      const next = enterAt(progress, state);
      x = next.x;
      y = next.y;
      scale = next.scale;
      rotor.style.opacity = String(enterOpacity(progress));
      button?.style.setProperty('transform', `rotate(${enterRotate(progress).toFixed(2)}deg)`);
      entering = true;
      if (progress >= 1) enterStartRef.current = null;
    }
    if (!entering) {
      rotor.style.removeProperty('opacity');
      button?.style.removeProperty('transform');
    }
    rotor.style.setProperty('--scope-shift-x', `${x.toFixed(2)}px`);
    rotor.style.setProperty('--scope-shift-y', `${y.toFixed(2)}px`);
    rotor.style.setProperty('--scope-scale', scale.toFixed(3));
    rotor.style.setProperty('--scope-stroke', `${state.stroke.toFixed(2)}px`);
  }, []);

  // Въезд пузыря при появлении выборки.
  useEffect(() => {
    if (!visible) {
      enterStartRef.current = null;
      if (enterRafRef.current) cancelAnimationFrame(enterRafRef.current);
      enterRafRef.current = 0;
      paint();
      return;
    }
    enterStartRef.current = reduceMotion() ? null : performance.now();
    paint();
    const tick = () => {
      paint();
      if (enterStartRef.current !== null && !reduceMotion()) enterRafRef.current = requestAnimationFrame(tick);
      else enterRafRef.current = 0;
    };
    if (!reduceMotion()) enterRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (enterRafRef.current) cancelAnimationFrame(enterRafRef.current);
      enterRafRef.current = 0;
    };
  }, [visible, paint]);

  // Магнит к курсору во время драга и рамка превью дропа.
  useEffect(() => {
    const target = () => {
      const pointer = !(mode === 'drop-skip') && dragging ? pointerRef.current : null;
      if (!pointer) {
        return { x: SHIFT_X, y: SHIFT_Y, prox: 0, scale: 1, stroke: mode === 'drop-skip' ? 0 : mode === 'drop-new' ? STROKE_DROP_NEW : STROKE_IDLE };
      }
      const host = rotorRef.current?.parentElement;
      if (!host) return { x: SHIFT_X, y: SHIFT_Y, prox: 0, scale: 1, stroke: mode === 'drop-skip' ? 0 : mode === 'drop-new' ? STROKE_DROP_NEW : STROKE_IDLE };
      const rect = host.getBoundingClientRect();
      const dx = pointer.x - (rect.left + rect.width / 2);
      const dy = pointer.y - (rect.top + rect.height / 2);
      const distance = Math.hypot(dx, dy);
      const prox = Math.max(0, Math.min(1, 1 - distance / PROX_RADIUS));
      const d = distance || 1;
      return {
        x: SHIFT_X + dx / d * PROX_TRAVEL * prox,
        y: SHIFT_Y + dy / d * PROX_TRAVEL * prox,
        prox,
        scale: 1 + PROX_SCALE * prox,
        stroke: mode === 'drop-skip' ? 0 : mode === 'drop-new' ? STROKE_DROP_NEW + prox * STROKE_DROP_NEW_PROX : STROKE_IDLE,
      };
    };
    const frame = () => {
      magnetRafRef.current = 0;
      const to = target();
      const state = stateRef.current;
      if (reduceMotion()) {
        stateRef.current = to;
        paint();
        if (dragging) magnetRafRef.current = requestAnimationFrame(frame);
        return;
      }
      state.x += (to.x - state.x) * LERP;
      state.y += (to.y - state.y) * LERP;
      state.prox += (to.prox - state.prox) * LERP;
      state.scale += (to.scale - state.scale) * LERP;
      state.stroke += (to.stroke - state.stroke) * LERP;
      paint();
      const done = Math.abs(to.x - state.x) < LERP_EPS
        && Math.abs(to.y - state.y) < LERP_EPS
        && Math.abs(to.prox - state.prox) < 0.002
        && Math.abs(to.scale - state.scale) < 0.0005
        && Math.abs(to.stroke - state.stroke) < 0.1;
      if (done) stateRef.current = { ...to };
      if (dragging || !done) magnetRafRef.current = requestAnimationFrame(frame);
    };
    magnetRafRef.current = requestAnimationFrame(frame);
    return () => {
      if (magnetRafRef.current) cancelAnimationFrame(magnetRafRef.current);
      magnetRafRef.current = 0;
    };
  }, [pointerRef, dragging, mode, paint]);

  // Вспышка рамки: граница «съедается» к новой толщине через класс.
  useEffect(() => {
    const previous = acceptRef.current;
    acceptRef.current = acceptTick;
    if (!acceptTick || acceptTick === previous) return;
    const rotor = rotorRef.current;
    const bubble = rotor?.querySelector('.scope-bubble');
    if (!rotor || !bubble) return;
    rotor.style.setProperty('--scope-stroke-from', window.getComputedStyle(bubble).borderTopWidth);
    rotor.classList.remove('scope-bubble-rotor--pop', 'scope-bubble-rotor--pop-out');
    void rotor.offsetWidth;
    rotor.classList.add('scope-bubble-rotor--pop');
    window.setTimeout(() => rotor.classList.remove('scope-bubble-rotor--pop'), POP_MS);
  }, [acceptTick]);

  useEffect(() => {
    const previous = removeRef.current;
    removeRef.current = removeTick;
    if (!removeTick || removeTick === previous) return;
    const rotor = rotorRef.current;
    const bubble = rotor?.querySelector('.scope-bubble');
    if (!rotor || !bubble) return;
    rotor.style.setProperty('--scope-stroke-from', window.getComputedStyle(bubble).borderTopWidth);
    rotor.classList.remove('scope-bubble-rotor--pop', 'scope-bubble-rotor--pop-out');
    void rotor.offsetWidth;
    rotor.classList.add('scope-bubble-rotor--pop-out');
    window.setTimeout(() => rotor.classList.remove('scope-bubble-rotor--pop-out'), POP_MS);
  }, [removeTick]);

  // Дрожь счётчика при добавлении/удалении.
  useEffect(() => {
    const previous = wobbleRef.current;
    wobbleRef.current = wobbleTick;
    if (!wobbleTick || wobbleTick === previous) return;
    const slot = rotorRef.current?.querySelector('.scope-bubble__count-slot');
    if (!slot) return;
    slot.classList.remove('scope-bubble__count-slot--wobble');
    void slot.getBoundingClientRect().width;
    slot.classList.add('scope-bubble__count-slot--wobble');
    window.setTimeout(() => slot.classList.remove('scope-bubble__count-slot--wobble'), WOBBLE_MS);
  }, [wobbleTick]);

  const shown = taskCount > 0;
  const countRef = useRef(taskCount);
  if (taskCount > 0) countRef.current = taskCount;
  const label: TranslationKey = mode === 'drop-new' ? 'scope.bubbleDrop' : mode === 'drop-skip' ? 'scope.bubbleAlready' : 'scope.bubbleHint';

  return (
    <div className={`scope-bubble-wrap${visible ? '' : ' scope-bubble-wrap--out'}${!visible && instantExit ? ' scope-bubble-wrap--out-instant' : ''}`}>
      <div ref={rotorRef} className="scope-bubble-rotor">
        <button
          ref={buttonRef}
          type="button"
          className={`scope-bubble scope-bubble--${mode}`}
          data-scope-bubble
          data-section-id="selection:scope"
          onClick={onOpen}
        >
          <span className="scope-bubble__icon" aria-hidden="true"><IconScope className="icon-24" /></span>
          <span className="scope-bubble__label">{t(label)}</span>
          <span className="scope-bubble__count-slot" data-shown={shown}>
            <span className="scope-bubble__count">{shown ? taskCount : countRef.current}</span>
          </span>
        </button>
      </div>
    </div>
  );
}
