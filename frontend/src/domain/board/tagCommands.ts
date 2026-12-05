import { TaskStatus, type ITask } from '../../types/task';
import type { ITag } from '../../types/tag';
import type { BoardState, BoardUpdate } from './types';
import { isSeparatorName } from '../../utils/separatorName';

// Имя тега — идентичность: сверяемся без учёта регистра.
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

/**
 * Идентичность тега: сепараторы выведены из уникальности (их может быть
 * сколько угодно с одинаковым именем), поэтому сепараторные сущности
 * сравниваются по `id`, а обычные — по имени.
 */
const sameTag = (a: ITag, b: ITag) => (a.id ? a.id === b.id : a.name === b.name && !b.separator);

const hasTag = (task: ITask, name: string) =>
  task.tags?.some((value) => sameName(value, name)) ?? false;

/** Тег без хвостового « N» — база для генерации числителя. */
export function tagNameBase(name: string): string {
  return name.replace(/ \d+$/u, '');
}

/**
 * Первое свободное имя: при коллизии подставляется числитель «Имя 2»,
 * «Имя 3»… База — имя без хвостового числа, отсчёт — с числа оригинала
 * («Отчёт 2» при занятом «Отчёт 2» → «Отчёт 3»). Архивные теги и имена
 * сепараторов не блокируют (сепараторы выведены из уникальности).
 * Написание входа сохраняется; уникальность — без регистра.
 */
export function uniqueTagName(existing: readonly ITag[], name: string): string {
  // Архивные сущности и имена сепараторов не блокируют — фильтр встроен,
  // чтобы ни один путь создания не забыл о политике.
  const active = existing.filter((tag) => !tag.archived && !tag.separator);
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
 * новых сущностей — как в переданных именах. Необязательные `sources`
 * несут оформление импортируемых сущностей: недостающий тег создаётся
 * копией файла-источника, а не дефолтным.
 */
export function ensureTagEntities(board: BoardState, names: readonly string[], sources?: readonly ITag[]): BoardState {
  // Дефолтное прочтение справочника: доска без тегов из старых путей —
  // пустой справочник. Сепараторы имя регулярной сущности не заменяют:
  // теги задач требуют обычную сущность, сепаратор задач не держит.
  const existing = board.tags ?? [];
  const known = new Set(existing.filter((tag) => !tag.archived && !tag.separator).map((tag) => tag.name.toLowerCase()));
  const missing: ITag[] = [];
  for (const name of names) {
    const folded = name.toLowerCase();
    if (!known.has(folded)) {
      known.add(folded);
      const source = sources?.find((item) => !item.archived && !item.separator && sameName(item.name, name));
      missing.push(source ? { ...structuredClone(source) } : { name });
    }
  }
  return missing.length ? { ...board, tags: [...existing, ...missing] } : board;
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
  // Новый тег задач не держит: дефис-имя делает его сепаратором. Сепаратор
  // выводится из уникальности — числитель к нему не применяется.
  create: (tag: ITag): BoardUpdate => (board) => {
    const next: ITag = { ...tag };
    if (isSeparatorName(tag.name)) next.separator = true;
    return { ...board, tags: [...board.tags, next] };
  },
  update: (previous: string, patch: Partial<Omit<ITag, 'name'>> & { name?: string }, id?: string): BoardUpdate => (board) => {
    // Сепараторы сравниваются по id: двух обычных тегов с одинаковым
    // именем не бывает, а сепараторов — бывает сколько угодно.
    const tag = board.tags.find((item) => id ? item.id === id : item.name === previous);
    if (!tag) return board;
    const { name, ...rest } = patch;
    const trimmed = name?.trim();
    const nameChanged = Boolean(trimmed && !sameName(trimmed, tag.name));
    // Правило сепаратора — до уникализации: дефис-имя на пустом теге
    // (включая архивные задачи) даёт линию, а сепаратор выведен из
    // уникальности — имя берётся как введено, без числителя.
    const becomesSeparator = Boolean(trimmed) && isSeparatorName(trimmed!) &&
      !board.tasks.some((task) => hasTag(task, tag.name));
    const nextName = nameChanged && trimmed
      ? (becomesSeparator ? trimmed! : uniqueTagName(board.tags.filter((item) => item !== tag && !item.archived), trimmed!))
      : tag.name;
    const nextSeparator = nameChanged
      ? isSeparatorName(nextName) && !board.tasks.some((task) => hasTag(task, tag.name))
      : tag.separator ?? false;
    // Сепаратор выведен из уникальности: идентичность — id. Обычный тег,
    // ставший сепаратором, получает id; сепаратор, ставший обычным тегом,
    // его сбрасывает; сепаратор с другим дефисом сохраняет свой.
    const nextId = nextSeparator ? tag.id ?? crypto.randomUUID() : undefined;
    const next: ITag = { ...tag, ...rest, name: nextName };
    if (nextSeparator) next.separator = true;
    else delete next.separator;
    if (nextId) next.id = nextId;
    else delete next.id;
    return {
      ...board,
      tags: board.tags.map((item) => item === tag ? next : item),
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
  move: (name: string, targetIndex: number, id?: string): BoardUpdate => (board) => {
    // Сепараторы драгаются по id: имена у линий могут повторяться.
    const dragged = board.tags.find((tag) => (id ? tag.id === id : tag.name === name && !tag.archived));
    if (!dragged) return board;
    const active = board.tags.filter((tag) => !tag.archived && !sameTag(tag, dragged));
    active.splice(Math.max(0, Math.min(targetIndex, active.length)), 0, dragged);
    let index = 0;
    return { ...board, tags: board.tags.map((tag) => tag.archived ? tag : active[index++]) };
  },
  duplicate: (tag: ITag, tasks: ITask[], index: number): BoardUpdate => (board) =>
    ({ ...board, tags: insertTagAt(board.tags, tag, index, true), tasks: [...board.tasks, ...tasks] }),
  // Настоящее удаление сепаратора: задач у него нет (инвариант правила),
  // чистить нечего. Сущность сравнивается по id (у линий он есть).
  remove: (tag: ITag): BoardUpdate => (board) =>
    ({ ...board, tags: board.tags.filter((item) => !sameTag(item, tag)) }),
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
