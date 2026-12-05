import { insertionIndex, type BoardState, type BoardUpdate, type SelectionData, type TaskPosition } from './types';

// Команды выборок (скоупа) — зеркало ноябрьской предметной модели:
// членство задач в выборке правится упорядоченным списком, все изменения —
// чистые обновления BoardState и проходят общую историю (undo/redo).

const updateSelection = (board: BoardState, id: string, patch: (selection: SelectionData) => SelectionData): BoardState => ({
  ...board,
  selections: board.selections.map((selection) => selection.id === id ? patch(selection) : selection),
});

/** Создание выборки в списке доски. */
export function createSelection(selection: SelectionData): BoardUpdate {
  return (board) => ({ ...board, selections: [...board.selections, selection] });
}

/** Правка меты выборки (имя/иконка/цвет). */
export function patchSelection(id: string, patch: Partial<Omit<SelectionData, 'id' | 'taskIds'>>): BoardUpdate {
  return (board) => updateSelection(board, id, (selection) => ({ ...selection, ...patch }));
}

/** Удаление выборки (задачи остаются на доске). */
export function removeSelection(id: string): BoardUpdate {
  return (board) => ({ ...board, selections: board.selections.filter((selection) => selection.id !== id) });
}

/**
 * Добавление задач в выборку с вставкой на позицию дропа (по умолчанию —
 * в конец). Уже присутствующие задачи не дублируются; повтор без изменений
 * не создаёт undo-точку.
 */
export function addToScope(selectionId: string, taskIds: string | string[], position?: TaskPosition): BoardUpdate {
  return (board) => {
    const selection = board.selections.find((item) => item.id === selectionId);
    if (!selection) return board;
    const added = (typeof taskIds === 'string' ? [taskIds] : taskIds).filter((taskId) => !selection.taskIds.includes(taskId));
    if (!added.length) return board;
    const rest = selection.taskIds.filter((taskId) => !added.includes(taskId));
    const index = insertionIndex(rest.map((taskId) => ({ id: taskId })), position);
    return updateSelection(board, selectionId, (item) => ({
      ...item,
      taskIds: [...rest.slice(0, index), ...added, ...rest.slice(index)],
    }));
  };
}

/**
 * Обёртка «вставка задач с членством в выборке»: выполняет исходное
 * обновление и тут же кладёт новые задачи в скоуп — обе правки проходят
 * историю одной undo-точкой (операция откатывается целиком).
 */
export function insertIntoScope(update: BoardUpdate, selectionId: string, taskIds: string[]): BoardUpdate {
  return (board) => addToScope(selectionId, taskIds)(update(board));
}

/** Обёртка вставки задач в скоуп активной выборки (режим «Задачи»). */
export type ScopeInsert = (update: BoardUpdate, taskIds: string[]) => BoardUpdate;

/** Удаление задач из выборки. */
export function removeFromScope(selectionId: string, taskIds: string | string[]): BoardUpdate {
  return (board) => {
    const selection = board.selections.find((item) => item.id === selectionId);
    if (!selection) return board;
    const removing = new Set(typeof taskIds === 'string' ? [taskIds] : taskIds);
    if (!selection.taskIds.some((taskId) => removing.has(taskId))) return board;
    return updateSelection(board, selectionId, (item) => ({
      ...item,
      taskIds: item.taskIds.filter((taskId) => !removing.has(taskId)),
    }));
  };
}

/** Перенос задачи внутри выборки на позицию дропа. */
export function moveInScope(selectionId: string, taskId: string, position?: TaskPosition): BoardUpdate {
  return (board) => {
    const selection = board.selections.find((item) => item.id === selectionId);
    if (!selection) return board;
    const rest = selection.taskIds.filter((item) => item !== taskId);
    const index = insertionIndex(rest.map((item) => ({ id: item })), position);
    const next = [...rest.slice(0, index), taskId, ...rest.slice(index)];
    return updateSelection(board, selectionId, (item) =>
      item.taskIds.length === next.length && item.taskIds.every((id, at) => id === next[at])
        ? item
        : { ...item, taskIds: next });
  };
}

/** Полная перестановка членства выборки (драг списка скоупа). */
export function reorderScope(selectionId: string, taskIds: string[]): BoardUpdate {
  return (board) => updateSelection(board, selectionId, (selection) =>
    selection.taskIds.length === taskIds.length && selection.taskIds.every((id, at) => id === taskIds[at])
      ? selection
      : { ...selection, taskIds: [...taskIds] });
}

/**
 * Назначение задачи на исполнителя (планирование скоупа: «Спланирована»
 * кладёт карточку на исполнителя — у задачи остаётся ровно он).
 */
export function assignTaskTo(taskId: string, assigneeId: string): BoardUpdate {
  return (board) => {
    let changed = false;
    const tasks = board.tasks.map((task) => {
      if (task.id !== taskId) return task;
      const current = task.assignees ?? [];
      if (current.length === 1 && current[0] === assigneeId) return task;
      changed = true;
      return { ...task, assignees: [assigneeId] };
    });
    return changed ? { ...board, tasks } : board;
  };
}

/**
 * Подчистка членства после любых правок доски: удалённые задачи выпадают
 * из выборок, дубли срезаются с сохранением порядка (правило «данные
 * согласованы» из сырой модели ноября).
 */
export function pruneSelections(board: BoardState): BoardState {
  if (!board.selections?.length) return board;
  const alive = new Set(board.tasks.map((task) => task.id));
  let changed = false;
  const selections = board.selections.map((selection) => {
    const seen = new Set<string>();
    const taskIds = selection.taskIds.filter((taskId) =>
      alive.has(taskId) ? !seen.has(taskId) && (seen.add(taskId), true) : (changed = true, false));
    if (taskIds.length === selection.taskIds.length) return selection;
    changed = true;
    return { ...selection, taskIds };
  });
  return changed ? { ...board, selections } : board;
}
