import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { TaskStatus, type ITask } from '../../types/task';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { ITrack } from '../../types/track';
import type { IAssignee } from '../../types/assignee';
import { useTranslation } from '../../i18n/LangContext';
import { assigneePortrait, assigneeRotate, assigneeLetterColor } from '../../utils/assigneeAvatars';
import { IconCheck24, IconChevronRight24, IconScopeRoundEnd } from '../Icons';
import { ScopeTaskCard } from './ScopeTaskCard';

export type PlanSlot = { kind: 'task'; id: string } | { kind: 'round-end' };

interface ScopePlanningProps {
  queue: PlanSlot[];
  tasks: ITask[];
  tags?: ITag[];
  types?: IType[];
  tracks?: ITrack[];
  assignees?: IAssignee[];
  onAssign: (task: ITask, assigneeId: string) => void;
  onManual: (task: ITask) => void;
  onSkip: (task: ITask) => void;
  onRemove: (task: ITask) => void;
  onPassRoundEnd: () => void;
  onDone: () => void;
  onEdit: (task: ITask) => void;
}

interface Ghost {
  id: number;
  kind: 'assign' | 'skip' | 'manual' | 'round-end';
  task?: ITask;
  x: number;
  y: number;
  rotate: number;
  fromX: number;
  fromY: number;
  fromRotate: number;
}

interface MagnetEntry {
  id: string;
  el: HTMLElement;
  cx: number;
  cy: number;
  rect: Rect;
  x: number;
  y: number;
  scale: number;
  targetX: number;
  targetY: number;
  targetScale: number;
}

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface DragCapture {
  pointerId: number;
  startX: number;
  startY: number;
  moved: boolean;
  x: number;
  y: number;
}

// Числа планирования — эталон ноябрьской сборки.
const STACK_VISIBLE = 5;
const ROUND_END_ID = 'round-end';
const DRAG_START_PX = 4;
const ROTATE_MAX = 10;
const ROTATE_FACTOR = 0.03;
const TILT_MAX = 16;
const TILT_FACTOR = 0.05;
const GHOST_MS = 620;
const RISE_MS = 235;
const APEX_MS = 30;
const FALL_MS = 270;
const FLIGHT_MS = RISE_MS + APEX_MS + FALL_MS;
const RISE_Y = -280;
const FALL_Y = -18;
const APEX_SCALE = 0.75;
const FALL_SCALE = 0.6;
const MAGNET_RADIUS = 280;
const NEAREST_PX = 40;
const MAGNET_TRAVEL = 32;
const MAGNET_LERP = 0.15;
const MAGNET_EPS = 0.15;
const POP_MS = 650;
const STACK_BLURS = [0, 1, 2, 3, 5, 8, 13, 21, 34];

const reduceMotion = () => document.documentElement.hasAttribute('data-reduce-motion');
const lerp = (from: number, to: number, p: number) => from + (to - from) * p;
const power5Out = (e: number) => 1 - (1 - e) ** 5;
const cubeOut = (e: number) => 1 - (1 - e) ** 3;
const cubicInOut = (e: number) => (e < 0.5 ? 4 * e ** 3 : 1 - (-2 * e + 2) ** 3 / 2);
const stackBlur = (index: number) => (index <= 1 ? 0 : STACK_BLURS[Math.min(index - 1, STACK_BLURS.length - 1)]);

function rectDistance(a: Rect, b: Rect): number {
  const dx = Math.max(b.left - a.right, a.left - b.right, 0);
  const dy = Math.max(b.top - a.bottom, a.top - b.bottom, 0);
  return Math.hypot(dx, dy);
}

function clampPoint(rect: Rect, x: number, y: number) {
  return {
    x: Math.min(Math.max(x, rect.left), rect.right),
    y: Math.min(Math.max(y, rect.top), rect.bottom),
  };
}

const dragRotate = (x: number) =>
  Math.max(-ROTATE_MAX, Math.min(ROTATE_MAX, -x * ROTATE_FACTOR));

function dragTilt(x: number, y: number) {
  const clamp = (value: number) => Math.max(-TILT_MAX, Math.min(TILT_MAX, value));
  return { x: clamp(-y * TILT_FACTOR), y: clamp(x * TILT_FACTOR) };
}

/** Переменные драга верхней карточки; возвращает её геометрию. */
function applyDragVars(el: HTMLElement, x: number, y: number): Rect {
  el.style.setProperty('--drag-x', `${x}px`);
  el.style.setProperty('--drag-y', `${y}px`);
  el.style.setProperty('--drag-rotate', `${dragRotate(x)}deg`);
  const tilt = dragTilt(x, y);
  el.style.setProperty('--drag-tilt-x', `${tilt.x}deg`);
  el.style.setProperty('--drag-tilt-y', `${tilt.y}deg`);
  const rect = el.getBoundingClientRect();
  return { left: rect.left, top: rect.top, right: rect.right, bottom: rect.bottom };
}

/** Карточка-призрак: «улетает» на исполнителя, в пропуск — за «Скоуп закончился». */
function PlanGhost({ ghost, tags, types, tracks, assignees }: {
  ghost: Ghost;
  tags?: ITag[];
  types?: IType[];
  tracks?: ITrack[];
  assignees?: IAssignee[];
}) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const animated = ghost.kind === 'skip' || ghost.kind === 'round-end';
  const restTransform = `translate(-50%, -50%) translate3d(${ghost.fromX}px, ${ghost.fromY}px, 0) scale(1) rotateX(10deg) rotate(${ghost.fromRotate}deg)`;

  useLayoutEffect(() => {
    if (!animated) return;
    const el = ref.current;
    if (!el) return;
    const start = performance.now();
    let raf = 0;
    const frame = (now: number) => {
      const elapsed = now - start;
      let x = 0;
      let y = RISE_Y;
      let scale = APEX_SCALE;
      let rotate = ghost.rotate;
      let blur = 0;
      let brightness = 1;
      if (elapsed < RISE_MS) {
        const p = Math.max(0, elapsed / RISE_MS);
        const e = power5Out(p);
        x = lerp(ghost.fromX, 0, e);
        y = lerp(ghost.fromY, RISE_Y, e);
        scale = lerp(1, APEX_SCALE, cubeOut(p));
        rotate = lerp(ghost.fromRotate, ghost.rotate, e);
        el.dataset.skipPhase = 'rise';
      } else if (elapsed < RISE_MS + APEX_MS) {
        el.dataset.skipPhase = 'apex';
        el.style.zIndex = '-1';
      } else {
        const p = Math.min(1, (elapsed - RISE_MS - APEX_MS) / FALL_MS);
        const e = cubicInOut(p);
        y = lerp(RISE_Y, FALL_Y, e);
        scale = lerp(APEX_SCALE, FALL_SCALE, e);
        rotate = lerp(ghost.rotate, 0, e);
        blur = lerp(0, 3, e);
        brightness = lerp(1, 0.6, e);
        el.dataset.skipPhase = 'fall';
        el.style.zIndex = '-1';
      }
      el.style.transform = `translate(-50%, -50%) translate3d(${x}px, ${y}px, 0) scale(${scale}) rotateX(10deg) rotate(${rotate}deg)`;
      el.style.filter = `blur(${blur}px) brightness(${brightness})`;
      if (elapsed < FLIGHT_MS) raf = requestAnimationFrame(frame);
      else el.dataset.skipPhase = 'done';
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [animated, ghost.fromRotate, ghost.fromX, ghost.fromY, ghost.rotate]);

  return (
    <div
      ref={ref}
      className={`scope-planning__card ${ghost.kind === 'round-end' ? 'scope-planning__card--round-end ' : ''}scope-planning__ghost scope-planning__ghost--${ghost.kind}`}
      data-plan-ghost={ghost.kind}
      aria-hidden="true"
      style={{
        '--ghost-x': `${ghost.x}px`,
        '--ghost-y': `${ghost.y}px`,
        '--ghost-from-x': `${ghost.fromX}px`,
        '--ghost-from-y': `${ghost.fromY}px`,
        '--ghost-from-rotate': `${ghost.fromRotate}deg`,
        ...(animated
          ? {
              transform: restTransform,
              filter: 'blur(0px) brightness(1)',
              zIndex: 20,
              '--ghost-rotate': `${ghost.rotate}deg`,
            }
          : {}),
      } as CSSProperties}
    >
      {ghost.kind === 'round-end' ? (
        <>
          <IconScopeRoundEnd className="scope-planning__round-end-icon" aria-hidden="true" />
          <span className="scope-planning__round-end-label">{t('scope.planning.roundEnd')}</span>
        </>
      ) : ghost.task ? (
        <ScopeTaskCard task={ghost.task} tags={tags} types={types} tracks={tracks} assignees={assignees} showPriority withTrack />
      ) : null}
    </div>
  );
}

/**
 * Планирование скоупа (эталон ноябрьской сборки): колода карточек в центре,
 * кольцо исполнителей, «призраки» вылетающих карточек и кнопки шага.
 * Верхнюю карточку можно тащить на исполнителя — портреты разъезжаются от
 * карточки магнитом.
 */
export function ScopePlanning({
  queue,
  tasks,
  tags,
  types,
  tracks,
  assignees,
  onAssign,
  onManual,
  onSkip,
  onRemove,
  onPassRoundEnd,
  onDone,
  onEdit,
}: ScopePlanningProps) {
  const { t } = useTranslation();
  const stageRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ x: number; y: number; overAssigneeId: string | null } | null>(null);
  const [ghosts, setGhosts] = useState<Ghost[]>([]);
  const ghostSeqRef = useRef(0);
  const ghostTimersRef = useRef<Set<number>>(new Set());
  const [liftedId, setLiftedId] = useState<string | null>(null);
  const captureRef = useRef<DragCapture | null>(null);
  const dragRectRef = useRef<Rect | null>(null);
  const magnetsRef = useRef<MagnetEntry[]>([]);
  const magnetRafRef = useRef(0);
  const [poppedId, setPoppedId] = useState<string | null>(null);
  const popTimerRef = useRef<number | null>(null);

  useEffect(() => () => {
    for (const timer of ghostTimersRef.current) window.clearTimeout(timer);
    ghostTimersRef.current.clear();
    if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
  }, []);

  // Магнит: портреты в кольце слегка отталкиваются от тащимой карточки.
  useEffect(() => {
    const targetFor = (entry: MagnetEntry) => {
      const card = drag ? dragRectRef.current : null;
      if (!card) return { x: 0, y: 0, scale: 0 };
      const prox = Math.max(0, Math.min(1, 1 - rectDistance(card, entry.rect) / MAGNET_RADIUS));
      if (prox <= 0) return { x: 0, y: 0, scale: 0 };
      const closest = clampPoint(card, entry.cx, entry.cy);
      const dx = closest.x - entry.cx;
      const dy = closest.y - entry.cy;
      const distance = Math.hypot(dx, dy) || 1;
      return {
        x: dx / distance * MAGNET_TRAVEL * prox,
        y: dy / distance * MAGNET_TRAVEL * prox,
        scale: prox,
      };
    };
    const frame = () => {
      magnetRafRef.current = 0;
      let settled = true;
      for (const entry of magnetsRef.current) {
        const to = targetFor(entry);
        entry.targetX = to.x;
        entry.targetY = to.y;
        entry.targetScale = to.scale;
        if (reduceMotion()) {
          entry.x = to.x;
          entry.y = to.y;
          entry.scale = to.scale;
        } else {
          entry.x += (to.x - entry.x) * MAGNET_LERP;
          entry.y += (to.y - entry.y) * MAGNET_LERP;
          entry.scale += (to.scale - entry.scale) * MAGNET_LERP;
        }
        entry.el.style.setProperty('--mx', `${entry.x.toFixed(2)}px`);
        entry.el.style.setProperty('--my', `${entry.y.toFixed(2)}px`);
        entry.el.style.setProperty('--mag-scale', entry.scale.toFixed(3));
        if (Math.abs(to.x - entry.x) >= MAGNET_EPS
          || Math.abs(to.y - entry.y) >= MAGNET_EPS
          || Math.abs(to.scale - entry.scale) >= 0.0015) settled = false;
      }
      if (drag || !settled) magnetRafRef.current = requestAnimationFrame(frame);
    };
    magnetRafRef.current = requestAnimationFrame(frame);
    return () => {
      if (magnetRafRef.current) cancelAnimationFrame(magnetRafRef.current);
      magnetRafRef.current = 0;
    };
  }, [drag]);

  // Вылет карточки-призрака (назначение / пропуск / конец круга).
  const spawnGhost = useCallback((kind: Ghost['kind'], task: ITask | undefined, assigneeId?: string, from = { x: 0, y: 0, rotate: 0 }) => {
    if (reduceMotion()) return;
    let x = 0;
    let y = 0;
    if (kind === 'assign' && assigneeId) {
      const element = document.querySelector(`[data-plan-assignee="${CSS.escape(assigneeId)}"]`);
      const stage = stageRef.current;
      if (element && stage) {
        const target = element.getBoundingClientRect();
        const host = stage.getBoundingClientRect();
        x = target.left + target.width / 2 - (host.left + host.width / 2);
        y = target.top + target.height / 2 - (host.top + host.height / 2);
      }
    }
    const rotate = kind === 'skip' ? Math.random() * 16 - 8 : 0;
    const id = ++ghostSeqRef.current;
    setGhosts((current) => [...current, { id, kind, task, x, y, rotate, fromX: from.x, fromY: from.y, fromRotate: from.rotate }]);
    const timer = window.setTimeout(() => {
      ghostTimersRef.current.delete(timer);
      setGhosts((current) => current.filter((item) => item.id !== id));
    }, GHOST_MS);
    ghostTimersRef.current.add(timer);
  }, []);

  const spawnRoundEndGhost = useCallback(() => {
    if (reduceMotion()) return;
    const rotate = Math.random() * 16 - 8;
    const id = ++ghostSeqRef.current;
    setGhosts((current) => [...current, {
      id, kind: 'round-end', x: 0, y: 0, rotate, fromX: 0, fromY: 0, fromRotate: 0,
    }]);
    const timer = window.setTimeout(() => {
      ghostTimersRef.current.delete(timer);
      setGhosts((current) => current.filter((item) => item.id !== id));
    }, GHOST_MS);
    ghostTimersRef.current.add(timer);
  }, []);

  const byId = new Map(tasks.map((task) => [task.id, task]));
  const activeAssignees = (assignees ?? []).filter((item) => !item.archived && !item.separator);
  const top = queue[0];
  const topTask = top?.kind === 'task' ? byId.get(top.id) : undefined;
  const roundEndWaiting = top?.kind === 'round-end' && queue.some((slot, index) => index > 0 && slot.kind === 'task');
  const queueDone = queue.length === 1 && queue[0].kind === 'round-end';

  const handlePassRoundEnd = useCallback(() => {
    if (top?.kind !== 'round-end' || !roundEndWaiting) return;
    spawnRoundEndGhost();
    onPassRoundEnd();
  }, [top, roundEndWaiting, spawnRoundEndGhost, onPassRoundEnd]);

  const nearestAssignee = (card: Rect): string | null => {
    let best: string | null = null;
    let bestDistance = Infinity;
    for (const entry of magnetsRef.current) {
      const distance = rectDistance(card, entry.rect);
      if (distance <= NEAREST_PX && distance < bestDistance) {
        bestDistance = distance;
        best = entry.id;
      }
    }
    return best;
  };

  const onTopPointerDown = (event: ReactPointerEvent<HTMLElement>) => {
    if (!topTask) return;
    if ((event.target as Element).closest('button, input')) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    captureRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      moved: false,
      x: 0,
      y: 0,
    };
    dragRectRef.current = applyDragVars(event.currentTarget, 0, 0);
    magnetsRef.current = Array.from(stageRef.current?.querySelectorAll<HTMLElement>('[data-plan-assignee]') ?? []).map((element) => {
      const portrait = (element.querySelector('.scope-planning__portrait') ?? element).getBoundingClientRect();
      return {
        id: element.dataset.planAssignee ?? '',
        el: element,
        cx: portrait.left + portrait.width / 2,
        cy: portrait.top + portrait.height / 2,
        rect: { left: portrait.left, top: portrait.top, right: portrait.right, bottom: portrait.bottom },
        x: 0,
        y: 0,
        scale: 0,
        targetX: 0,
        targetY: 0,
        targetScale: 0,
      };
    });
  };

  const onTopPointerMove = (event: ReactPointerEvent<HTMLElement>) => {
    const capture = captureRef.current;
    if (!capture || capture.pointerId !== event.pointerId) return;
    const dx = event.clientX - capture.startX;
    const dy = event.clientY - capture.startY;
    if (!capture.moved && Math.hypot(dx, dy) < DRAG_START_PX) return;
    capture.moved = true;
    if (topTask) setLiftedId((current) => current ?? topTask.id);
    dragRectRef.current = applyDragVars(event.currentTarget, dx, dy);
    capture.x = dx;
    capture.y = dy;
    const over = nearestAssignee(dragRectRef.current);
    setDrag({ x: dx, y: dy, overAssigneeId: over });
  };

  const onTopPointerUp = (event: ReactPointerEvent<HTMLElement>) => {
    const capture = captureRef.current;
    if (!capture || capture.pointerId !== event.pointerId) return;
    captureRef.current = null;
    setDrag(null);
    setLiftedId(null);
    if (!topTask) return;
    if (!capture.moved) {
      dragRectRef.current = null;
      onEdit(topTask);
      return;
    }
    const over = nearestAssignee(applyDragVars(event.currentTarget, capture.x, capture.y));
    dragRectRef.current = null;
    if (over) {
      spawnGhost('assign', topTask, over, { x: capture.x, y: capture.y, rotate: dragRotate(capture.x) });
      onAssign(topTask, over);
      if (!reduceMotion()) {
        setPoppedId(over);
        if (popTimerRef.current !== null) window.clearTimeout(popTimerRef.current);
        popTimerRef.current = window.setTimeout(() => setPoppedId(null), POP_MS);
      }
    }
  };

  const onTopPointerCancel = () => {
    captureRef.current = null;
    dragRectRef.current = null;
    setDrag(null);
    setLiftedId(null);
  };

  const lifted = liftedId !== null;
  const overAssignee = drag?.overAssigneeId
    ? activeAssignees.find((item) => item.id === drag.overAssigneeId)
    : undefined;
  const skipPending = new Set(ghosts.filter((ghost) => ghost.kind === 'skip' && ghost.task).map((ghost) => ghost.task!.id));
  const roundEndPending = ghosts.some((ghost) => ghost.kind === 'round-end');
  const depth = lifted ? STACK_VISIBLE + 1 : STACK_VISIBLE;

  type StackEntry = { slot: PlanSlot; displayIndex: number; isTop: boolean; isLifted: boolean; key: string };
  let displayIndex = 0;
  const stack: StackEntry[] = queue.slice(0, depth).map((slot, index) => {
    const isLifted = lifted && slot.kind === 'task' && slot.id === liftedId;
    return {
      slot,
      displayIndex: isLifted ? 0 : displayIndex++,
      isTop: index === 0,
      isLifted,
      key: slot.kind === 'task' ? slot.id : ROUND_END_ID,
    };
  });

  return (
    <div className="scope-planning" data-scope-planning>
      <div className="scope-planning__stage" ref={stageRef}>
        <ul className="scope-planning__ring">
          {activeAssignees.map((assignee, index) => {
            const portrait = assigneePortrait(assignee);
            const letter = assignee.name.charAt(0);
            const angle = index * 2 * Math.PI / Math.max(activeAssignees.length, 1);
            return (
              <li
                key={assignee.id}
                className={[
                  'scope-planning__assignee',
                  drag?.overAssigneeId === assignee.id ? 'scope-planning__assignee--target' : '',
                  poppedId === assignee.id ? 'scope-planning__assignee--popped' : '',
                ].filter(Boolean).join(' ')}
                data-plan-assignee={assignee.id}
                style={{
                  ['--sp-sin' as string]: Math.sin(angle).toFixed(4),
                  ['--sp-cos' as string]: (-Math.cos(angle)).toFixed(4),
                  ...(assignee.color ? { ['--assignee-color' as string]: `var(--track-${assignee.color})` } : {}),
                  ...assigneeRotate(assignee),
                } as CSSProperties}
              >
                <span
                  className="scope-planning__portrait"
                  style={{ color: assigneeLetterColor(assignee.color) }}
                >
                  {portrait ? <img src={portrait} alt="" /> : letter}
                </span>
                <span className="scope-planning__assignee-name">{assignee.name}</span>
              </li>
            );
          })}
        </ul>

        <ul className="scope-planning__stack">
          {stack.map(({ slot, displayIndex: position, isTop, isLifted, key }) => {
            if (slot.kind !== 'task') {
              const pending = position > 0 && roundEndPending;
              return (
                <li
                  key={key}
                  className={`scope-planning__card scope-planning__card--round-end${pending ? ' scope-planning__card--skip-pending' : ''}`}
                  data-plan-card={ROUND_END_ID}
                  data-plan-round-end
                  style={{
                    ['--i' as string]: position,
                    ['--stack-blur' as string]: `${stackBlur(position)}px`,
                  } as CSSProperties}
                >
                  <IconScopeRoundEnd className="scope-planning__round-end-icon" aria-hidden="true" />
                  <span className="scope-planning__round-end-label">{t('scope.planning.roundEnd')}</span>
                </li>
              );
            }
            const task = byId.get(slot.id);
            if (!task) return null;
            const pending = !isTop && skipPending.has(task.id);
            const tinted = isTop && !!drag && !!overAssignee?.color;
            return (
              <li
                key={key}
                className={[
                  'scope-planning__card',
                  isTop ? 'scope-planning__card--top' : '',
                  isLifted ? 'scope-planning__card--lifted' : '',
                  pending ? 'scope-planning__card--skip-pending' : '',
                  task.status === TaskStatus.Closed ? 'scope-planning__card--closed' : '',
                  isTop && drag ? 'scope-planning__card--dragging' : '',
                  tinted ? 'scope-planning__card--tinted' : '',
                ].filter(Boolean).join(' ')}
                data-plan-card={task.id}
                style={{
                  ['--i' as string]: position,
                  ['--stack-blur' as string]: `${stackBlur(position)}px`,
                  ...(isTop && drag
                    ? {
                        ['--drag-x' as string]: `${drag.x}px`,
                        ['--drag-y' as string]: `${drag.y}px`,
                        ['--drag-rotate' as string]: `${dragRotate(drag.x)}deg`,
                        ['--drag-tilt-x' as string]: `${dragTilt(drag.x, drag.y).x}deg`,
                        ['--drag-tilt-y' as string]: `${dragTilt(drag.x, drag.y).y}deg`,
                        ['--drag-z' as string]: '160px',
                        ['--drag-lift-scale' as string]: '0.886',
                      }
                    : {}),
                  ...(tinted ? { ['--tint-color' as string]: `var(--track-${overAssignee!.color})` } : {}),
                } as CSSProperties}
                {...(isTop
                  ? {
                      onPointerDown: onTopPointerDown,
                      onPointerMove: onTopPointerMove,
                      onPointerUp: onTopPointerUp,
                      onPointerCancel: onTopPointerCancel,
                    }
                  : {})}
              >
                <ScopeTaskCard task={task} tags={tags} types={types} tracks={tracks} assignees={assignees} showPriority withTrack />
              </li>
            );
          })}
        </ul>

        {ghosts.map((ghost) => (
          <PlanGhost key={ghost.id} ghost={ghost} tags={tags} types={types} tracks={tracks} assignees={assignees} />
        ))}

        <div className={`scope-planning__controls${queueDone ? ' scope-planning__controls--done' : ''}`} data-plan-controls>
          <div className="scope-planning__controls-row scope-planning__controls-row--plan">
            <button
              type="button"
              className="scope-planning__control scope-planning__control--manual"
              data-plan-manual
              disabled={!topTask}
              aria-hidden={queueDone}
              tabIndex={queueDone ? -1 : 0}
              onClick={() => {
                if (!topTask) return;
                spawnGhost('manual', topTask);
                onManual(topTask);
              }}
            >
              <IconCheck24 className="scope-planning__control-icon" aria-hidden="true" />
              {t('scope.planning.manualButton')}
            </button>
            <button
              type="button"
              className="scope-planning__control scope-planning__control--skip"
              data-plan-skip
              disabled={!topTask && !roundEndWaiting}
              aria-hidden={queueDone}
              tabIndex={queueDone ? -1 : 0}
              onClick={() => {
                if (roundEndWaiting) {
                  handlePassRoundEnd();
                  return;
                }
                if (!topTask) return;
                spawnGhost('skip', topTask, undefined, { x: 0, y: 0, rotate: 0 });
                onSkip(topTask);
              }}
            >
              {t('scope.planning.skipButton')}
              <IconChevronRight24 className="scope-planning__control-icon" aria-hidden="true" />
            </button>
            <button
              type="button"
              className="scope-planning__control scope-planning__control--remove"
              data-plan-remove
              disabled={!topTask}
              aria-hidden={queueDone}
              tabIndex={queueDone ? -1 : 0}
              onClick={() => {
                if (!topTask) return;
                spawnGhost('manual', topTask);
                onRemove(topTask);
              }}
            >
              {t('scope.planning.removeButton')}
            </button>
          </div>
          <div className="scope-planning__controls-row scope-planning__controls-row--done">
            <button
              type="button"
              className="scope-planning__control scope-planning__control--done"
              data-plan-done
              aria-hidden={!queueDone}
              tabIndex={queueDone ? 0 : -1}
              onClick={onDone}
            >
              {t('scope.planning.doneButton')}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
