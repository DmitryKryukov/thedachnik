import { useCallback, useEffect, useRef, useState, type MouseEvent } from 'react';
import type { ITask } from '../../../types/task';
import { activatePopupOwner, registerPopupOwner } from '../../../hooks/popupRegistry';

export interface TaskFocusState { taskId: string; rect: DOMRect; sectionKey?: string }

export function useTaskFocus() {
  const [state, setState] = useState<TaskFocusState | null>(null);
  const current = useRef(state);
  current.current = state;
  const close = useCallback(() => setState(null), []);
  useEffect(() => registerPopupOwner(close), [close]);
  const open = useCallback((event: MouseEvent<HTMLElement>, task: ITask, sectionKey?: string) => {
    event.preventDefault(); event.stopPropagation();
    if (current.current?.taskId === task.id) return;
    activatePopupOwner(close);
    setState({ taskId: task.id, rect: event.currentTarget.getBoundingClientRect(), sectionKey });
  }, [close]);
  useEffect(() => {
    if (!state) return;
    const outside = (event: PointerEvent) => {
      if (!(event.target as HTMLElement).closest('.task-focus-card, .task-context-menu')) close();
    };
    const escape = (event: KeyboardEvent) => { if (event.key === 'Escape') close(); };
    const scroll = (event: Event) => {
      if (!(event.target instanceof Element && event.target.closest('.task-context-menu'))) close();
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    document.addEventListener('scroll', scroll, true);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
      document.removeEventListener('scroll', scroll, true);
    };
  }, [state, close]);
  return { state, open, close };
}
