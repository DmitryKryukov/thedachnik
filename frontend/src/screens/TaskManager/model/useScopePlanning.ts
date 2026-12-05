import { useCallback, useEffect, useRef, useState } from 'react';
import type { ITask } from '../../../types/task';

/**
 * Планирование скоупа (эталон ноябрьской сборки): сессия раскладывания
 * карточек по исполнителям. Очередь — слоты «задача»/«конец круга»;
 * назначение снимает карточку с очереди и кладёт её на исполнителя
 * (задача на доске получает ровно его), «Пропустить» двигает карточку за
 * «Скоуп закончился», «Спланирована» и «Убрать из скоупа» — мимо очереди.
 *
 * Шаги «Назначить» и «Убрать» дублируются на доске (undoable-команды), шаги
 * очереди живут в локальной истории сессии; Ctrl+Z/Ctrl+Shift+Z в режиме
 * планирования ходят по сессии и сквозь неё дёргают историю доски.
 */

export type PlanSlot = { kind: 'task'; id: string } | { kind: 'round-end' };

export interface PlanSession {
  queue: PlanSlot[];
  /** Задача → исполнитель, на которого карточка положена картой. */
  assignments: Record<string, string>;
  /** «Спланирована»: убрана из очереди без назначения на доске. */
  manual: string[];
}

type PlanStepKind = 'assign' | 'remove' | 'queue';
interface PlanStep {
  type: PlanStepKind;
  before: PlanSession;
  after: PlanSession;
}

const roundEnd: PlanSlot = { kind: 'round-end' };

const buildSession = (scopeTaskIds: string[]): PlanSession => ({
  queue: [...scopeTaskIds.map((id) => ({ kind: 'task', id } as PlanSlot)), roundEnd],
  assignments: {},
  manual: [],
});

/** Задача уже назначена ровно на этого исполнителя. */
const assignedTo = (task: ITask | undefined, assigneeId: string): boolean =>
  !!task && !task.archived && task.assignees?.length === 1 && task.assignees[0] === assigneeId;

export interface ScopePlanningOptions {
  scopeTaskIds: string[];
  tasks: ITask[];
  /** Назначение на доске (undoable); true — доска изменилась. */
  onAssignBoard: (taskId: string, assigneeId: string) => boolean;
  /** Удаление из скоупа на доске (undoable); true — доска изменилась. */
  onRemoveBoard: (taskId: string) => boolean;
  onUndoBoard: () => string | null;
  onRedoBoard: () => string | null;
}

export function useScopePlanning({
  scopeTaskIds,
  tasks,
  onAssignBoard,
  onRemoveBoard,
  onUndoBoard,
  onRedoBoard,
}: ScopePlanningOptions) {
  const [open, setOpen] = useState(false);
  const [state, setState] = useState<{ session: PlanSession; past: PlanStep[]; future: PlanStep[] }>(() => ({
    session: buildSession(scopeTaskIds),
    past: [],
    future: [],
  }));
  const stateRef = useRef(state);
  stateRef.current = state;
  const scopeIdsRef = useRef(scopeTaskIds);
  scopeIdsRef.current = scopeTaskIds;
  const assignBoardRef = useRef(onAssignBoard);
  assignBoardRef.current = onAssignBoard;
  const removeBoardRef = useRef(onRemoveBoard);
  removeBoardRef.current = onRemoveBoard;
  const undoBoardRef = useRef(onUndoBoard);
  undoBoardRef.current = onUndoBoard;
  const redoBoardRef = useRef(onRedoBoard);
  redoBoardRef.current = onRedoBoard;

  const commit = useCallback((next: typeof state) => {
    stateRef.current = next;
    setState(next);
  }, []);

  const step = useCallback((type: PlanStepKind, update: (session: PlanSession) => PlanSession) => {
    const current = stateRef.current;
    const session = update(current.session);
    if (session === current.session) return;
    commit({
      session,
      past: [...current.past, { type, before: current.session, after: session }],
      future: [],
    });
  }, [commit]);

  // Вход в планирование сбрасывает сессию на текущий состав скоупа.
  const enter = useCallback(() => {
    commit({ session: buildSession(scopeIdsRef.current), past: [], future: [] });
    setOpen(true);
  }, [commit]);

  const exit = useCallback(() => setOpen(false), []);

  // Назначить: карточка ложится на исполнителя. Правка доски повторяется в
  // истории сессии — её undo зовёт историю доски (шаг «assign»).
  const assign = useCallback((taskId: string, assigneeId: string) => {
    const changed = assignBoardRef.current(taskId, assigneeId);
    step(changed ? 'assign' : 'queue', (session) => ({
      ...session,
      assignments: { ...session.assignments, [taskId]: assigneeId },
      queue: session.queue.filter((slot) => !(slot.kind === 'task' && slot.id === taskId)),
    }));
  }, [step]);

  // «Спланирована»: карточка уходит с очереди без правки доски.
  const markManual = useCallback((taskId: string) => {
    step('queue', (session) => session.manual.includes(taskId) ? session : ({
      ...session,
      manual: [...session.manual, taskId],
      queue: session.queue.filter((slot) => !(slot.kind === 'task' && slot.id === taskId)),
    }));
  }, [step]);

  // «Пропустить»: карточка встаёт за «Скоуп закончился».
  const skip = useCallback((taskId: string) => {
    step('queue', (session) => {
      const rest = session.queue.filter((slot) => !(slot.kind === 'task' && slot.id === taskId));
      return { ...session, queue: [...rest, { kind: 'task', id: taskId }] };
    });
  }, [step]);

  // «Убрать из скоупа»: задача уходит со сковороды доски (undoable) и из
  // сессии целиком.
  const removeFromScope = useCallback((taskId: string) => {
    const changed = removeBoardRef.current(taskId);
    step(changed ? 'remove' : 'queue', (session) => {
      const assignments = { ...session.assignments };
      delete assignments[taskId];
      return {
        ...session,
        assignments,
        manual: session.manual.filter((id) => id !== taskId),
        queue: session.queue.filter((slot) => !(slot.kind === 'task' && slot.id === taskId)),
      };
    });
  }, [step]);

  // «Пропустить» по концу круга: «Скоуп закончился» встаёт в конец очереди.
  const passRoundEnd = useCallback(() => {
    const current = stateRef.current;
    const found = current.session.queue.findIndex((slot) => slot.kind === 'round-end');
    if (found < 0) return;
    const rest = current.session.queue.filter((_slot, index) => index !== found);
    commit({
      ...current,
      session: { ...current.session, queue: [...rest, roundEnd] },
    });
  }, [commit]);

  // Undo/redo сессии: шаги с правкой доски сначала откатывают доску; если её
  // история ответила отказом — шаг не выполняется.
  const undo = useCallback((): string | null => {
    const current = stateRef.current;
    const last = current.past[current.past.length - 1];
    if (!last) return null;
    let boardOperation: string | null = null;
    if (last.type === 'assign' || last.type === 'remove') {
      boardOperation = undoBoardRef.current();
      if (!boardOperation) return null;
    }
    commit({
      session: last.before,
      past: current.past.slice(0, -1),
      future: [...current.future, last],
    });
    return boardOperation ?? 'queue';
  }, [commit]);

  const redo = useCallback((): string | null => {
    const current = stateRef.current;
    const last = current.future[current.future.length - 1];
    if (!last) return null;
    let boardOperation: string | null = null;
    if (last.type === 'assign' || last.type === 'remove') {
      boardOperation = redoBoardRef.current();
      if (!boardOperation) return null;
    }
    commit({
      session: last.after,
      past: [...current.past, last],
      future: current.future.slice(0, -1),
    });
    return boardOperation ?? 'queue';
  }, [commit]);

  // Очередь подстраивается под доску: назначенная карточка уходит с очереди,
  // снятая с исполнителя — возвращается в начало; удалённые и архивные
  // задачи выпадают.
  useEffect(() => {
    if (!open) return;
    const current = stateRef.current;
    const session = current.session;
    const byId = new Map(tasks.map((task) => [task.id, task]));
    let queue = [...session.queue];
    let changed = false;
    for (const [taskId, assigneeId] of Object.entries(session.assignments)) {
      const inQueue = queue.some((slot) => slot.kind === 'task' && slot.id === taskId);
      if (assignedTo(byId.get(taskId), assigneeId)) {
        if (inQueue) {
          queue = queue.filter((slot) => !(slot.kind === 'task' && slot.id === taskId));
          changed = true;
        }
      } else if (!inQueue) {
        queue = [{ kind: 'task', id: taskId }, ...queue];
        changed = true;
      }
    }
    const alive = queue.filter((slot) => slot.kind === 'round-end' || (byId.get(slot.id) && !byId.get(slot.id)!.archived));
    if (alive.length !== queue.length) {
      queue = alive;
      changed = true;
    }
    if (changed) commit({ ...current, session: { ...session, queue } });
  }, [tasks, open, commit]);

  return {
    open,
    enter,
    exit,
    queue: state.session.queue,
    assign,
    markManual,
    skip,
    removeFromScope,
    passRoundEnd,
    undo,
    redo,
  };
}

export type ScopePlanningApi = ReturnType<typeof useScopePlanning>;
