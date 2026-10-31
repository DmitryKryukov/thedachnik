import { TaskStatus, type ITask } from '../../types/task';
import type { IType } from '../../types/type';
import type { BoardState, BoardUpdate } from './types';
import { isSeparatorName } from '../../utils/separatorName';

// Имя типа — идентичность: сверяемся без учёта регистра.
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const hasType = (task: ITask, name: string) =>
  task.type !== undefined && sameName(task.type, name);

/**
 * Идентичность типа: сепараторы выведены из уникальности (их может быть
 * сколько угодно с одинаковым именем), поэтому сепараторные сущности
 * сравниваются по `id`, а обычные — по имени.
 */
const sameType = (a: IType, b: IType) => (a.id ? a.id === b.id : a.name === b.name && !b.separator);

/** Тип без хвостового « N» — база для генерации числителя. */
export function typeNameBase(name: string): string {
  return name.replace(/ \d+$/u, '');
}

/**
 * Первое свободное имя: при коллизии подставляется числитель «Имя 2»,
 * «Имя 3»… База — имя без хвостового числа, отсчёт — с числа оригинала.
 * Архивные типы и имена сепараторов не блокируют (сепараторы выведены
 * из уникальности). Написание входа сохраняется; уникальность — без
 * регистра.
 */
export function uniqueTypeName(existing: readonly IType[], name: string): string {
  const active = existing.filter((type) => !type.archived && !type.separator);
  const taken = (candidate: string) => active.some((type) => sameName(type.name, candidate));
  if (!taken(name)) return name;
  const match = / (\d+)$/u.exec(name);
  const stem = match ? name.slice(0, -match[0].length) : name;
  let number = Math.max(2, match ? Number(match[1]) : 1);
  while (taken(`${stem} ${number}`)) number += 1;
  return `${stem} ${number}`;
}

/**
 * Гарантия «у типа есть сущность»: дополняет доску активными типами
 * с дефолтным оформлением для имён, которых ещё нет (буфер, импорт,
 * снимки посторонних файлов). Порядок и написание новых сущностей —
 * как в переданных именах. Необязательные `sources` несут оформление
 * импортируемых сущностей: недостающий тип создаётся копией
 * файла-источника, а не дефолтным.
 */
export function ensureTypeEntities(board: BoardState, names: readonly string[], sources?: readonly IType[]): BoardState {
  // Дефолтное прочтение справочника: доска без типов из старых путей —
  // пустой справочник. Сепараторы имя регулярной сущности не заменяют:
  // типы задач требуют обычную сущность, сепаратор задач не держит.
  const existing = board.types ?? [];
  const known = new Set(existing.filter((type) => !type.archived && !type.separator).map((type) => type.name.toLowerCase()));
  const missing: IType[] = [];
  for (const name of names) {
    const folded = name.toLowerCase();
    if (!known.has(folded)) {
      known.add(folded);
      const source = sources?.find((item) => !item.archived && !item.separator && sameName(item.name, name));
      missing.push(source ? { ...structuredClone(source) } : { name });
    }
  }
  return missing.length ? { ...board, types: [...existing, ...missing] } : board;
}

/** Активные типы доски в порядке ленты. */
export function activeTypes(board: BoardState): IType[] {
  return board.types.filter((type) => !type.archived);
}

export function insertTypeAt(types: IType[], type: IType, index: number, active = false): IType[] {
  let physicalIndex = Math.max(0, Math.min(index, types.length));
  if (active) {
    const targets = types.filter((item) => !item.archived);
    const anchor = targets[Math.max(0, index)];
    physicalIndex = anchor ? types.indexOf(anchor) : types.length;
  }
  const next = [...types];
  next.splice(physicalIndex, 0, type);
  return next;
}

export const typeCommands = {
  // Новый тип задач не держит: дефис-имя делает его сепаратором. Сепаратор
  // выведен из уникальности — числитель к нему не применяется.
  create: (type: IType): BoardUpdate => (board) => {
    const next: IType = { ...type };
    if (isSeparatorName(type.name)) next.separator = true;
    return { ...board, types: [...board.types, next] };
  },
  update: (previous: string, patch: Partial<Omit<IType, 'name'>> & { name?: string }, id?: string): BoardUpdate => (board) => {
    // Сепараторы сравниваются по id: двух обычных типов с одинаковым
    // именем не бывает, а сепараторов — бывает сколько угодно.
    const type = board.types.find((item) => id ? item.id === id : item.name === previous);
    if (!type) return board;
    const { name, ...rest } = patch;
    const trimmed = name?.trim();
    const nameChanged = Boolean(trimmed && !sameName(trimmed, type.name));
    // Правило сепаратора — до уникализации: дефис-имя на пустом типе
    // (включая архивные задачи) даёт линию, а сепаратор выведен из
    // уникальности — имя берётся как введено, без числителя.
    const becomesSeparator = Boolean(trimmed) && isSeparatorName(trimmed!) &&
      !board.tasks.some((task) => hasType(task, type.name));
    const nextName = nameChanged && trimmed
      ? (becomesSeparator ? trimmed! : uniqueTypeName(board.types.filter((item) => item !== type && !item.archived), trimmed!))
      : type.name;
    const nextSeparator = nameChanged
      ? isSeparatorName(nextName) && !board.tasks.some((task) => hasType(task, type.name))
      : type.separator ?? false;
    // Сепаратор выведен из уникальности: идентичность — id. Обычный тип,
    // ставший сепаратором, получает id; сепаратор, ставший обычным типом,
    // его сбрасывает; сепаратор с другим дефисом сохраняет свой.
    const nextId = nextSeparator ? type.id ?? crypto.randomUUID() : undefined;
    const next: IType = { ...type, ...rest, name: nextName };
    if (nextSeparator) next.separator = true;
    else delete next.separator;
    if (nextId) next.id = nextId;
    else delete next.id;
    return {
      ...board,
      types: board.types.map((item) => item === type ? next : item),
      tasks: sameName(nextName, type.name) ? board.tasks : board.tasks.map((task) =>
        hasType(task, type.name) ? { ...task, type: nextName } : task),
    };
  },
  // Архив типа мягкий для сущности, но снимает значение со всех задач:
  // архивная колонка не строится, висеть типам на задачах незачем.
  // Удаление архива дочищает сами сущности.
  archive: (name: string): BoardUpdate => (board) => {
    const type = board.types.find((item) => item.name === name);
    if (!type || type.archived) return board;
    return {
      ...board,
      types: board.types.map((item) => item === type ? { ...type, archived: true } : item),
      tasks: board.tasks.map((task) => hasType(task, name) ? { ...task, type: undefined } : task),
    };
  },
  archiveTasks: (name: string): BoardUpdate => (board) =>
    ({ ...board, tasks: board.tasks.map((task) =>
      !task.archived && hasType(task, name) ? { ...task, archived: true } : task) }),
  /** Снять тип со всех задач: задачи остаются в своих треках. */
  strip: (name: string): BoardUpdate => (board) =>
    ({ ...board, tasks: board.tasks.map((task) => hasType(task, name) ? { ...task, type: undefined } : task) }),
  move: (name: string, targetIndex: number, id?: string): BoardUpdate => (board) => {
    // Сепараторы драгаются по id: имена у линий могут повторяться.
    const dragged = board.types.find((type) => (id ? type.id === id : type.name === name && !type.archived));
    if (!dragged) return board;
    const active = board.types.filter((type) => !type.archived && !sameType(type, dragged));
    active.splice(Math.max(0, Math.min(targetIndex, active.length)), 0, dragged);
    let index = 0;
    return { ...board, types: board.types.map((type) => type.archived ? type : active[index++]) };
  },
  duplicate: (type: IType, tasks: ITask[], index: number): BoardUpdate => (board) =>
    ({ ...board, types: insertTypeAt(board.types, type, index, true), tasks: [...board.tasks, ...tasks] }),
  // Настоящее удаление сепаратора: задач у него нет (инвариант правила),
  // чистить нечего. Сущность сравнивается по id (у линий он есть).
  remove: (type: IType): BoardUpdate => (board) =>
    ({ ...board, types: board.types.filter((item) => !sameType(item, type)) }),
};

/**
 * Автозавершение при установке типа: задача закрывается в той же
 * undo-точке, только если цель — колонка типа с включённой автоматикой,
 * задача этого типа раньше не имела и ещё не закрыта. Перестановка
 * инстанса на тип, который у задачи уже стоит, установкой не считается.
 */
export function completeAddedType(
  before: BoardState,
  tasks: ITask[],
  taskId: string,
  typeName: string | null,
): ITask[] {
  if (!typeName) return tasks;
  const type = before.types.find((item) => !item.archived && sameName(item.name, typeName));
  if (!type?.completeOnAdd) return tasks;
  const task = before.tasks.find((item) => item.id === taskId);
  if (!task || task.status === TaskStatus.Closed || hasType(task, typeName)) return tasks;
  return tasks.map((item) => item.id === taskId ? { ...item, status: TaskStatus.Closed } : item);
}