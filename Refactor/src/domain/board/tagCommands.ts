import { TaskStatus, type ITask } from '../../types/task';
import type { ITag } from '../../types/tag';
import type { BoardState, BoardUpdate } from './types';

// Имя тега — идентичность: сверяемся без учёта регистра.
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const hasTag = (task: ITask, name: string) =>
  task.tags?.some((value) => sameName(value, name)) ?? false;

/** Тег без хвостового « N» — база для генерации числителя. */
export function tagNameBase(name: string): string {
  return name.replace(/ \d+$/u, '');
}

/**
 * Первое свободное имя: при коллизии подставляется числитель «Имя 2»,
 * «Имя 3»… База — имя без хвостового числа, отсчёт — с числа оригинала
 * («Отчёт 2» при занятом «Отчёт 2» → «Отчёт 3»). Архивные теги имена
 * не блокируют. Написание входа сохраняется; уникальность — без регистра.
 */
export function uniqueTagName(existing: readonly ITag[], name: string): string {
  // Архивные сущности имена не блокируют — фильтр встроен, чтобы ни один
  // путь создания не забыл о политике.
  const active = existing.filter((tag) => !tag.archived);
  const taken = (candidate: string) => active.some((tag) => sameName(tag.name, candidate));
  if (!taken(name)) return name;
  const match = / (\d+)$/u.exec(name);
  const stem = match ? name.slice(0, -match[0].length) : name;
  let number = Math.max(2, match ? Number(match[1]) : 1);
  while (taken(`${stem} ${number}`)) number += 1;
  return `${stem} ${number}`;
}

/**
 * Гарантия «у тега есть сущность»: дополняет доску активными тегами
 * с дефолтным оформлением для имён, которых ещё нет. Порядок и написание
 * новых сущностей — как в переданных именах.
 */
export function ensureTagEntities(board: BoardState, names: readonly string[]): BoardState {
  const known = new Set(board.tags.filter((tag) => !tag.archived).map((tag) => tag.name.toLowerCase()));
  const missing: ITag[] = [];
  for (const name of names) {
    const folded = name.toLowerCase();
    if (!known.has(folded)) {
      known.add(folded);
      missing.push({ name });
    }
  }
  return missing.length ? { ...board, tags: [...board.tags, ...missing] } : board;
}

function stripTagFrom(task: ITask, name: string): ITask {
  const rest = task.tags?.filter((value) => !sameName(value, name)) ?? [];
  const next = { ...task };
  if (rest.length) next.tags = rest;
  else delete next.tags;
  return next;
}

/** Активные теги доски в порядке ленты. */
export function activeTags(board: BoardState): ITag[] {
  return board.tags.filter((tag) => !tag.archived);
}

export function insertTagAt(tags: ITag[], tag: ITag, index: number, active = false): ITag[] {
  let physicalIndex = Math.max(0, Math.min(index, tags.length));
  if (active) {
    const targets = tags.filter((item) => !item.archived);
    const anchor = targets[Math.max(0, index)];
    physicalIndex = anchor ? tags.indexOf(anchor) : tags.length;
  }
  const next = [...tags];
  next.splice(physicalIndex, 0, tag);
  return next;
}

export const tagCommands = {
  create: (tag: ITag): BoardUpdate => (board) => ({ ...board, tags: [...board.tags, tag] }),
  update: (previous: string, patch: Partial<Omit<ITag, 'name'>> & { name?: string }): BoardUpdate => (board) => {
    const tag = board.tags.find((item) => item.name === previous);
    if (!tag) return board;
    const { name, ...rest } = patch;
    const trimmed = name?.trim();
    // Переименование уникализирует имя среди активных тегов и переписывает
    // строки задач: имя тега — идентичность, одну правку оформляет одна
    // undo-точка.
    const nextName = trimmed && !sameName(trimmed, tag.name)
      ? uniqueTagName(board.tags.filter((item) => item !== tag && !item.archived), trimmed)
      : tag.name;
    return {
      ...board,
      tags: board.tags.map((item) => item === tag ? { ...tag, ...rest, name: nextName } : item),
      tasks: sameName(nextName, tag.name) ? board.tasks : board.tasks.map((task) =>
        hasTag(task, tag.name)
          ? { ...task, tags: task.tags!.map((value) => sameName(value, tag.name) ? nextName : value) }
          : task),
    };
  },
  // Архив тега мягкий для сущности, но снимает значение со всех задач:
  // архивная колонка не строится, висеть тегам на задачах незачем.
  // Удаление архива дочищает сами сущности.
  archive: (name: string): BoardUpdate => (board) => {
    const tag = board.tags.find((item) => item.name === name);
    if (!tag || tag.archived) return board;
    return {
      ...board,
      tags: board.tags.map((item) => item === tag ? { ...tag, archived: true } : item),
      tasks: board.tasks.map((task) => hasTag(task, name) ? stripTagFrom(task, name) : task),
    };
  },
  archiveTasks: (name: string): BoardUpdate => (board) =>
    ({ ...board, tasks: board.tasks.map((task) =>
      !task.archived && hasTag(task, name) ? { ...task, archived: true } : task) }),
  /** Снять тег со всех задач: задачи остаются в своих треках («Без тегов»). */
  strip: (name: string): BoardUpdate => (board) =>
    ({ ...board, tasks: board.tasks.map((task) => hasTag(task, name) ? stripTagFrom(task, name) : task) }),
  move: (name: string, targetIndex: number): BoardUpdate => (board) => {
    const dragged = board.tags.find((tag) => tag.name === name && !tag.archived);
    if (!dragged) return board;
    const active = board.tags.filter((tag) => !tag.archived && tag.name !== name);
    active.splice(Math.max(0, Math.min(targetIndex, active.length)), 0, dragged);
    let index = 0;
    return { ...board, tags: board.tags.map((tag) => tag.archived ? tag : active[index++]) };
  },
  duplicate: (tag: ITag, tasks: ITask[], index: number): BoardUpdate => (board) =>
    ({ ...board, tags: insertTagAt(board.tags, tag, index, true), tasks: [...board.tasks, ...tasks] }),
  /**
   * Дубль-ярлык: копия сущности вставляется по индексу активной ленты, а
   * задачи оригинала не копируются — каждая получает дополнительный
   * тег-копию и остаётся одной сущностью (живёт в обеих колонках).
   * Автоматика копии не срабатывает: жест дублирования, а не добавление
   * в колонку. Область — все неархивированные задачи с тегом, глобально.
   */
  shortcutDuplicate: (tag: ITag, originalName: string, index: number): BoardUpdate => (board) => ({
    ...board,
    tags: insertTagAt(board.tags, tag, index, true),
    tasks: board.tasks.map((task) =>
      !task.archived && hasTag(task, originalName) && !hasTag(task, tag.name)
        ? { ...task, tags: [...(task.tags ?? []), tag.name] }
        : task),
  }),
};

/**
 * Автозавершение при добавлении тега: задача закрывается в той же undo-точке,
 * только если цель — колонка тега с включённой автоматикой, задача её раньше
 * не имела и ещё не закрыта. Перестановка инстанса на тег, который уже есть,
 * добавлением не считается.
 */
export function completeAddedTag(
  before: BoardState,
  tasks: ITask[],
  taskId: string,
  tagName: string | null,
): ITask[] {
  if (!tagName) return tasks;
  const tag = before.tags.find((item) => !item.archived && sameName(item.name, tagName));
  if (!tag?.completeOnAdd) return tasks;
  const task = before.tasks.find((item) => item.id === taskId);
  if (!task || task.status === TaskStatus.Closed || hasTag(task, tagName)) return tasks;
  return tasks.map((item) => item.id === taskId ? { ...item, status: TaskStatus.Closed } : item);
}
