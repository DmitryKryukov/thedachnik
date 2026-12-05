import { useEffect, type RefObject } from 'react';
import { TASK_CUTS, type TaskCut } from '../../../types/task';
import { useHotkeys } from '../../../hooks/useHotkeys';

interface BoardShortcutActions {
  blocked: boolean;
  /** Режим планирования скоупа: буквенные хоткеи гаснут, undo/redo живут. */
  planning?: boolean;
  searchRef: RefObject<HTMLInputElement>;
  cut: TaskCut;
  hideCompleted: boolean;
  onCut: (cut: TaskCut) => void;
  onHideCompleted: (value: boolean) => void;
  onNewTask: () => void;
  onNewTrack: () => void;
  onNewTag: () => void;
  onNewType: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function useBoardShortcuts(actions: BoardShortcutActions) {
  const { hotkeysEnabled } = useHotkeys();
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || actions.blocked) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input:not([type="radio"]), textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
      const command = event.metaKey || event.ctrlKey;
      if (command && !event.altKey && (event.code === 'KeyZ' || event.code === 'KeyY')) {
        event.preventDefault();
        if (event.code === 'KeyY' || event.shiftKey) actions.onRedo();
        else actions.onUndo();
        return;
      }
      if (!hotkeysEnabled || command || event.altKey || actions.planning) return;
      const bindings: Record<string, () => void> = {
        // Shift+T контекстный: в разрезе тегов создаёт тег, в разрезе типов —
        // тип, иначе — трек.
        KeyT: actions.cut === 'tag' ? actions.onNewTag : actions.cut === 'type' ? actions.onNewType : actions.onNewTrack,
        KeyN: actions.onNewTask,
        KeyC: () => actions.onCut(TASK_CUTS[(TASK_CUTS.indexOf(actions.cut) + 1) % TASK_CUTS.length]),
        KeyH: () => actions.onHideCompleted(!actions.hideCompleted),
      };
      const action = event.shiftKey ? bindings[event.code] : event.code === 'Slash' ? () => actions.searchRef.current?.focus() : undefined;
      if (!action) return;
      event.preventDefault(); action();
    };
    document.addEventListener('keydown', keydown);
    return () => document.removeEventListener('keydown', keydown);
  }, [actions, hotkeysEnabled]);
}
