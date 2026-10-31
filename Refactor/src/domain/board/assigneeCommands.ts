import type { ITask } from '../../types/task';
import type { IAssignee } from '../../types/assignee';
import type { BoardState, BoardUpdate } from './types';
import { isSeparatorName } from '../../utils/separatorName';

// Исполнитель — сущность с идентификатором: задачи ссылаются на неё по
// id, поэтому имена могут совпадать (два «Ася» — допустимы), а
// переименование не трогает задачи.
const hasAssignee = (task: ITask, id: string) => task.assignees?.includes(id) ?? false;

function stripAssigneeFrom(task: ITask, id: string): ITask {
  const rest = task.assignees?.filter((value) => value !== id) ?? [];
  const next = { ...task };
  if (rest.length) next.assignees = rest;
  else delete next.assignees;
  return next;
}

/** Активные исполнители доски в порядке ленты. */
export function activeAssignees(board: BoardState): IAssignee[] {
  return (board.assignees ?? []).filter((assignee) => !assignee.archived);
}

export function insertAssigneeAt(assignees: IAssignee[], assignee: IAssignee, index: number, active = false): IAssignee[] {
  let physicalIndex = Math.max(0, Math.min(index, assignees.length));
  if (active) {
    const targets = assignees.filter((item) => !item.archived);
    const anchor = targets[Math.max(0, index)];
    physicalIndex = anchor ? assignees.indexOf(anchor) : assignees.length;
  }
  const next = [...assignees];
  next.splice(physicalIndex, 0, assignee);
  return next;
}

/**
 * Гарантия «у исполнителя есть сущность»: ссылки задач идут по id, поэтому
 * существующий переиспользуется, а отсутствующий создаётся копией
 * источника (имя/цвет/портрет; идентичность — id, имена могут
 * повторяться, числителя нет). Архивные и сепараторные источники
 * не переносятся.
 */
export function ensureAssigneeEntities(board: BoardState, sources: readonly IAssignee[]): BoardState {
  const existing = board.assignees ?? [];
  const known = new Set(existing.map((item) => item.id));
  const missing: IAssignee[] = [];
  for (const source of sources) {
    if (source.archived || source.separator || known.has(source.id)) continue;
    known.add(source.id);
    missing.push({ ...structuredClone(source) });
  }
  return missing.length ? { ...board, assignees: [...existing, ...missing] } : board;
}

export const assigneeCommands = {
  // Новый исполнитель задач не держит: дефис-имя делает его сепаратором.
  create: (assignee: IAssignee): BoardUpdate => (board) => {
    const next: IAssignee = { ...assignee };
    if (isSeparatorName(assignee.name)) next.separator = true;
    return { ...board, assignees: [...(board.assignees ?? []), next] };
  },
  // Правка имени/цвета/портрета: идентичность — id, задачи не
  // переписываются, одна правка — одна undo-точка. Смена имени применяет
  // правило сепаратора: дефис-имя на пустом исполнителе (включая
  // архивные задачи) даёт линию, задачи блокируют.
  update: (id: string, patch: Partial<Omit<IAssignee, 'id' | 'name'>> & { name?: string }): BoardUpdate => (board) => ({
    ...board,
    assignees: (board.assignees ?? []).map((item) => {
      if (item.id !== id) return item;
      if (patch.name === undefined) return { ...item, ...patch };
      // Пустой ввод сохраняет прежнее имя (модалка правки блокирует его
      // ошибкой, правило страхует остальные пути).
      const nextName = patch.name.trim() || item.name;
      const separator = isSeparatorName(nextName) && !board.tasks.some((task) => hasAssignee(task, id));
      const next: IAssignee = { ...item, ...patch, name: nextName };
      if (separator) next.separator = true;
      else delete next.separator;
      return next;
    }),
  }),
  // Настоящее удаление сепаратора: задач у него нет (инвариант правила),
  // чистить нечего.
  remove: (id: string): BoardUpdate => (board) =>
    ({ ...board, assignees: (board.assignees ?? []).filter((item) => item.id !== id) }),
  // Архив мягкий для сущности, но снимает значение со всех задач:
  // архивная колонка не строится, висеть исполнителям на задачах незачем.
  // Удаление архива дочищает сами сущности.
  archive: (id: string): BoardUpdate => (board) => {
    const assignee = (board.assignees ?? []).find((item) => item.id === id);
    if (!assignee || assignee.archived) return board;
    return {
      ...board,
      assignees: board.assignees.map((item) => item === assignee ? { ...assignee, archived: true } : item),
      tasks: board.tasks.map((task) => hasAssignee(task, id) ? stripAssigneeFrom(task, id) : task),
    };
  },
  archiveTasks: (id: string): BoardUpdate => (board) =>
    ({ ...board, tasks: board.tasks.map((task) =>
      !task.archived && hasAssignee(task, id) ? { ...task, archived: true } : task) }),
  /** Снять исполнителя со всех задач: задачи остаются в своих треках. */
  strip: (id: string): BoardUpdate => (board) =>
    ({ ...board, tasks: board.tasks.map((task) => hasAssignee(task, id) ? stripAssigneeFrom(task, id) : task) }),
  move: (id: string, targetIndex: number): BoardUpdate => (board) => {
    const dragged = (board.assignees ?? []).find((item) => item.id === id && !item.archived);
    if (!dragged) return board;
    const active = board.assignees.filter((item) => !item.archived && item.id !== id);
    active.splice(Math.max(0, Math.min(targetIndex, active.length)), 0, dragged);
    let index = 0;
    return { ...board, assignees: board.assignees.map((item) => item.archived ? item : active[index++]) };
  },
  duplicate: (assignee: IAssignee, tasks: ITask[], index: number): BoardUpdate => (board) =>
    ({ ...board, assignees: insertAssigneeAt(board.assignees ?? [], assignee, index, true),
      tasks: [...board.tasks, ...tasks] }),
  /**
   * Дубль-ярлык: копия сущности вставляется по индексу активной ленты, а
   * задачи оригинала не копируются — каждая получает дополнительного
   * исполнителя-копию и остаётся одной сущностью (живёт в обеих
   * колонках). Область — все неархивированные задачи с исполнителем,
   * глобально.
   */
  shortcutDuplicate: (assignee: IAssignee, originalId: string, index: number): BoardUpdate => (board) => ({
    ...board,
    assignees: insertAssigneeAt(board.assignees ?? [], assignee, index, true),
    tasks: board.tasks.map((task) =>
      !task.archived && hasAssignee(task, originalId) && !hasAssignee(task, assignee.id)
        ? { ...task, assignees: [...(task.assignees ?? []), assignee.id] }
        : task),
  }),
};
