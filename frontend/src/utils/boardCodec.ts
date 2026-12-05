import type { ITask } from '../types/task';
import { TRACK_COLORS, TRACK_ICONS, type ITrack, type TrackColor, type TrackIcon } from '../types/track';
import type { ITag } from '../types/tag';
import type { IType } from '../types/type';
import type { IAssignee } from '../types/assignee';
import type { SelectionData } from '../domain/board/types';
import { isPlainTask, isValidTask, parseTask } from './taskCodec';
import { isValidTrack, normalizeTrack } from './trackCodec';
import { isValidTag, normalizeTag } from './tagCodec';
import { isValidType, normalizeType } from './typeCodec';
import { isValidAssignee, normalizeAssignee } from './assigneeCodec';
import { isSeparatorName } from './separatorName';
import { LEGACY_TYPE_NAMES, seedTypes } from './typeSeed';
import { seedAssignees } from './assigneeSeed';
export const BOARD_VERSION = 5;

/**
 * Вид фрагмента в файле: файл — тот же v4-снимок, но поле `fragment`
 * задаёт семантику импорта. Отсутствие поля (и `board`) — замена доски
 * целиком; остальные — добавление куска в текущую доску. Значение
 * нормализуется при декоде и в состояние доски не попадает.
 */
export const BOARD_FRAGMENTS = ['board', 'track', 'tag', 'type', 'assignee', 'task', 'none'] as const;

export type BoardFragment = (typeof BOARD_FRAGMENTS)[number];

/**
 * Мета доски в файле полного экспорта: имя + оформление (иконка/цвет).
 * Поле только файловое (как `fragment`) — в состоянии доски не живёт;
 * файлы без меты (v4 и старше) импортируются прежней семантикой.
 */
export interface BoardMetaFile {
  name: string;
  icon?: TrackIcon;
  color?: TrackColor;
}

export interface BoardData {
  version: number;
  tracks: ITrack[];
  tasks: ITask[];
  tags: ITag[];
  types: IType[];
  assignees: IAssignee[];
  /** Выборки доски (документы v5 и фрагменты с выборками). */
  selections?: SelectionData[];
  fragment?: BoardFragment;
  meta?: BoardMetaFile;
}

export interface BoardIssue {
  code: 'json' | 'structure' | 'version' | 'board' | 'selection'
    | 'track' | 'task' | 'tag' | 'type' | 'assignee'
    | 'duplicate-id' | 'track-reference' | 'assignee-reference';
  path: string;
  message: string;
}

export type BoardParseResult =
  | { ok: true; board: BoardData; fragment: BoardFragment }
  | { ok: false; issues: BoardIssue[] };

/**
 * Разбор списка выборок для документов с выборками (v5 и их фрагменты):
 * обязательные id/имя, уникальность id, белые списки иконок/цветов и
 * канонизация членства — только существующие задачи, порядок сохраняется,
 * дубли срезаются. Общий код реестра и фрагментов: правила не дублируются.
 */
export function decodeSelectionList(
  raw: unknown,
  aliveTaskIds: ReadonlySet<string>,
  path: string,
  issues: BoardIssue[],
): SelectionData[] | null | undefined {
  if (raw === undefined) return undefined;
  if (!Array.isArray(raw)) {
    issues.push({ code: 'structure', path: `${path}.selections`, message: 'Выборки должны быть массивом' });
    return null;
  }
  const selections: SelectionData[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    const selectionPath = `${path}.selections`;
    if (!isPlainTask(item)) {
      issues.push({ code: 'selection', path: selectionPath, message: 'Выборка должна быть объектом' });
      continue;
    }
    const id = item.id;
    if (typeof id !== 'string' || !id) {
      issues.push({ code: 'selection', path: `${selectionPath}.id`, message: 'У выборки должен быть идентификатор' });
      continue;
    }
    if (seenIds.has(id)) {
      issues.push({ code: 'duplicate-id', path: `${selectionPath}.id`, message: 'Повторяющийся идентификатор выборки' });
      continue;
    }
    const name = item.name;
    if (typeof name !== 'string' || !name.trim()) {
      issues.push({ code: 'selection', path: `${selectionPath}.name`, message: 'У выборки должно быть имя' });
      continue;
    }
    const icon = item.icon;
    if (icon !== undefined && (typeof icon !== 'string' || !TRACK_ICONS.includes(icon as TrackIcon))) {
      issues.push({ code: 'selection', path: `${selectionPath}.icon`, message: 'Неизвестная иконка' });
      continue;
    }
    const color = item.color;
    if (color !== undefined && (typeof color !== 'string' || !TRACK_COLORS.includes(color as TrackColor))) {
      issues.push({ code: 'selection', path: `${selectionPath}.color`, message: 'Неизвестный цвет' });
      continue;
    }
    const rawTaskIds = item.taskIds;
    if (rawTaskIds !== undefined && !Array.isArray(rawTaskIds)) {
      issues.push({ code: 'selection', path: `${selectionPath}.taskIds`, message: 'Список задач выборки должен быть массивом' });
      continue;
    }
    const seenTasks = new Set<string>();
    seenIds.add(id);
    selections.push({
      id,
      name: name.trim(),
      ...(typeof icon === 'string' ? { icon: icon as TrackIcon } : {}),
      ...(typeof color === 'string' ? { color: color as TrackColor } : {}),
      taskIds: ((rawTaskIds as unknown[]) ?? []).filter((taskId): taskId is string =>
        typeof taskId === 'string' && aliveTaskIds.has(taskId) && !seenTasks.has(taskId) && (seenTasks.add(taskId), true)),
    });
  }
  return selections;
}

// Сущности тегов появились в версии 2. Файл версии 1 (и хранилище до
// миграции) справочник тегов не содержит — он выводится из тегов задач:
// каноническое написание, алфавитный порядок, дефолтное оформление.
function deriveTags(tasks: ITask[]): ITag[] {
  const seen = new Set<string>();
  const tags: ITag[] = [];
  for (const task of tasks) {
    for (const name of task.tags ?? []) {
      const folded = name.toLowerCase();
      if (!seen.has(folded)) {
        seen.add(folded);
        tags.push({ name });
      }
    }
  }
  return tags.sort((a, b) => a.name.localeCompare(b.name, 'ru'));
}

/**
 * Имена тегов уникальны без учёта регистра. Дубли во входных данных
 * (включая файлы версии 2) автонумеруются: «Имя 2», «Имя 3»… — политика
 * числителя единая для всех путей появления тегов. Сепараторы выведены
 * из числителя: имена-дефисы не портятся, одинаковые линии проходят
 * парами (задач они не держат).
 */
function dedupeTagNames(tags: ITag[]): ITag[] {
  const taken = new Set<string>();
  const result: ITag[] = [];
  for (const tag of tags) {
    if (isSeparatorName(tag.name) || !taken.has(tag.name.toLowerCase())) {
      taken.add(tag.name.toLowerCase());
      result.push(tag);
      continue;
    }
    const match = / (\d+)$/u.exec(tag.name);
    const stem = match ? tag.name.slice(0, -match[0].length) : tag.name;
    let number = Math.max(2, match ? Number(match[1]) : 1);
    while (taken.has(`${stem} ${number}`.toLowerCase())) number += 1;
    const name = `${stem} ${number}`;
    taken.add(name.toLowerCase());
    result.push({ ...tag, name });
  }
  return result;
}

/**
 * Справочник типов появился в версии 3, исполнителей — в версии 4.
 * Снимок версии 1/2 сидируется базовым словарём типов всегда (все шесть,
 * даже не встреченные в задачах), а enum-значения задач переписываются
 * на канонические имена. Снимок версии 1–3 сидируется базовым
 * справочником исполнителей (все четверо с фиксированными id), а имена
 * исполнителей в задачах переписываются в идентификаторы сущностей:
 * неизвестные имена авто-создаются. На снимках версии 3 сид типов и на
 * снимках версии 4 сид исполнителей не применяется — архив не воскресает.
 */

function dedupeTypeNames(types: IType[]): IType[] {
  const taken = new Set<string>();
  const result: IType[] = [];
  for (const type of types) {
    if (isSeparatorName(type.name) || !taken.has(type.name.toLowerCase())) {
      taken.add(type.name.toLowerCase());
      result.push(type);
      continue;
    }
    const match = / (\d+)$/u.exec(type.name);
    const stem = match ? type.name.slice(0, -match[0].length) : type.name;
    let number = Math.max(2, match ? Number(match[1]) : 1);
    while (taken.has(`${stem} ${number}`.toLowerCase())) number += 1;
    const name = `${stem} ${number}`;
    taken.add(name.toLowerCase());
    result.push({ ...type, name });
  }
  return result;
}

export function decodeBoardDocument(value: unknown): BoardParseResult {
  if (!isPlainTask(value) || !Array.isArray(value.tracks) || !Array.isArray(value.tasks)) {
    return { ok: false, issues: [{ code: 'structure', path: '', message: 'Доска должна содержать массивы tracks и tasks' }] };
  }
  // Файлы до появления поля версии — формат версии 1 (без справочников
  // тегов, типов и исполнителей); версии 2 не содержат типов, версии 3 —
  // исполнителей, версии 4 — меты доски.
  if (value.version !== undefined && value.version !== BOARD_VERSION &&
    value.version !== 1 && value.version !== 2 && value.version !== 3 && value.version !== 4) {
    return { ok: false, issues: [{ code: 'version', path: 'version', message: 'Версия доски не поддерживается' }] };
  }
  // Вид фрагмента строгий: неизвестное значение — ошибка всего файла
  // (all-or-nothing), а не молчаливая замена доски.
  const rawFragment = value.fragment;
  if (rawFragment !== undefined &&
    (typeof rawFragment !== 'string' || !BOARD_FRAGMENTS.includes(rawFragment as BoardFragment))) {
    return { ok: false, issues: [{ code: 'structure', path: 'fragment', message: 'Неизвестный вид фрагмента доски' }] };
  }
  // Мета доски (файл полного экспорта): строгая валидация — имя обязательно,
  // иконка/цвет только из справочников; неизвестное значение — ошибка файла.
  const rawMeta = value.meta;
  let meta: BoardMetaFile | undefined;
  if (rawMeta !== undefined) {
    if (!isPlainTask(rawMeta) || typeof rawMeta.name !== 'string' || !rawMeta.name.trim()) {
      return { ok: false, issues: [{ code: 'structure', path: 'meta', message: 'Некорректная мета доски' }] };
    }
    const rawIcon = rawMeta.icon;
    if (rawIcon !== undefined && (typeof rawIcon !== 'string' || !TRACK_ICONS.includes(rawIcon as TrackIcon))) {
      return { ok: false, issues: [{ code: 'structure', path: 'meta.icon', message: 'Неизвестная иконка доски' }] };
    }
    const rawColor = rawMeta.color;
    if (rawColor !== undefined && (typeof rawColor !== 'string' || !TRACK_COLORS.includes(rawColor as TrackColor))) {
      return { ok: false, issues: [{ code: 'structure', path: 'meta.color', message: 'Неизвестный цвет доски' }] };
    }
    meta = {
      name: rawMeta.name.trim(),
      ...(rawIcon !== undefined ? { icon: rawIcon as TrackIcon } : {}),
      ...(rawColor !== undefined ? { color: rawColor as TrackColor } : {}),
    };
  }
  const hasTagList = Array.isArray(value.tags);
  const hasTypeList = Array.isArray(value.types);
  const hasAssigneeList = Array.isArray(value.assignees);
  // Снимок без поля версии и версии 1/2 мигрирует: типы с enum-значениями
  // переписываются на имена базового словаря. Версии 1–3 мигрируют по
  // исполнителям: имена задач переписываются в id сущностей.
  const isLegacy = value.version === undefined || value.version === 1 || value.version === 2;
  const needsAssigneeMigration = value.version === undefined || value.version === 1 ||
    value.version === 2 || value.version === 3;

  const issues: BoardIssue[] = [];
  const tracks: ITrack[] = [];
  const tags: ITag[] = [];
  const types: IType[] = [];
  const assignees: IAssignee[] = [];
  const trackIds = new Set<string>();
  value.tracks.forEach((track: unknown, index: number) => {
    const path = `tracks[${index}]`;
    if (!isValidTrack(track)) {
      issues.push({ code: 'track', path, message: 'Некорректный трек' });
    } else if (trackIds.has(track.id)) {
      issues.push({ code: 'duplicate-id', path: `${path}.id`, message: 'Повторяющийся идентификатор трека' });
    } else {
      trackIds.add(track.id);
      tracks.push(normalizeTrack(track));
    }
  });
  if (hasTagList) {
    (value.tags as unknown[]).forEach((tag: unknown, index: number) => {
      const path = `tags[${index}]`;
      if (!isValidTag(tag)) {
        issues.push({ code: 'tag', path, message: 'Некорректный тег' });
      } else {
        tags.push(normalizeTag(tag));
      }
    });
  }
  if (hasTypeList) {
    (value.types as unknown[]).forEach((type: unknown, index: number) => {
      const path = `types[${index}]`;
      if (!isValidType(type)) {
        issues.push({ code: 'type', path, message: 'Некорректный тип' });
      } else {
        types.push(normalizeType(type));
      }
    });
  }
  const assigneeIds = new Set<string>();
  if (hasAssigneeList) {
    (value.assignees as unknown[]).forEach((assignee: unknown, index: number) => {
      const path = `assignees[${index}]`;
      if (!isValidAssignee(assignee)) {
        issues.push({ code: 'assignee', path, message: 'Некорректный исполнитель' });
      } else if (assigneeIds.has(assignee.id)) {
        issues.push({ code: 'duplicate-id', path: `${path}.id`, message: 'Повторяющийся идентификатор исполнителя' });
      } else {
        assigneeIds.add(assignee.id);
        assignees.push(normalizeAssignee(assignee));
      }
    });
  }

  const tasks: ITask[] = [];
  const taskIds = new Set<string>();
  value.tasks.forEach((task: unknown, index: number) => {
    const path = `tasks[${index}]`;
    if (!isValidTask(task) || !isPlainTask(task)) {
      issues.push({ code: 'task', path, message: 'Некорректная задача' });
      return;
    }
    if (taskIds.has(task.id as string)) {
      issues.push({ code: 'duplicate-id', path: `${path}.id`, message: 'Повторяющийся идентификатор задачи' });
      return;
    }
    taskIds.add(task.id as string);
    const parsedTask = parseTask(task);
    if (!trackIds.has(parsedTask.trackId)) {
      issues.push({ code: 'track-reference', path: `${path}.trackId`, message: 'Задача ссылается на неизвестный трек' });
      return;
    }
    tasks.push(parsedTask);
  });
  if (issues.length) return { ok: false, issues };

  // Теги задач вне справочника авто-создаются с дефолтным оформлением —
  // так же, как их создают правки задач и импорт (политика неизвестных
  // исполнителей). Имена сепараторов имя регулярной сущности не заменяют:
  // теги задач требуют обычную сущность, линии задач не держат.
  const known = new Set(tags.filter((tag) => !tag.archived && !tag.separator).map((tag) => tag.name.toLowerCase()));
  for (const task of tasks) {
    for (const name of task.tags ?? []) {
      const folded = name.toLowerCase();
      if (!known.has(folded)) {
        known.add(folded);
        tags.push({ name });
      }
    }
  }
  // Типы задач вне справочника — та же политика неизвестных значений:
  // сущность создаётся с дефолтным оформлением (на legacy-снимке словарь
  // уже содержит все шесть, так что дополнение ловит только посторонние
  // строки).
  if (isLegacy) {
    // Сид базового словаря — одноразовый: всегда при чтении v1/2 и
    // никогда на снимках v3 (архив не воскресает).
    types.push(...seedTypes());
    for (const task of tasks) {
      if (task.type) task.type = LEGACY_TYPE_NAMES.get(task.type) ?? task.type;
    }
  }
  const knownTypes = new Set(types.filter((type) => !type.archived && !type.separator).map((type) => type.name.toLowerCase()));
  for (const task of tasks) {
    if (!task.type) continue;
    const folded = task.type.toLowerCase();
    if (!knownTypes.has(folded)) {
      knownTypes.add(folded);
      types.push({ name: task.type });
    }
  }
  // Исполнители: задачи хранят идентификаторы сущностей. На снимках
  // версии 1–3 (и хранилище до миграции) они хранили имена — переписываем
  // в id: сидовые исполнители матчятся по имени, неизвестные имена
  // авто-создаются в порядке первого появления. На снимках версии 4
  // ссылки задач на отсутствующих исполнителей — ошибка импорта.
  if (needsAssigneeMigration) {
    assignees.push(...seedAssignees());
    const byName = new Map<string, IAssignee>();
    for (const assignee of assignees) byName.set(assignee.name, assignee);
    for (const task of tasks) {
      if (!task.assignees?.length) continue;
      task.assignees = task.assignees.map((name) => {
        const known = byName.get(name);
        if (known) return known.id;
        const created: IAssignee = { id: crypto.randomUUID(), name };
        byName.set(name, created);
        assignees.push(created);
        return created.id;
      });
    }
  } else {
    for (const task of tasks) {
      for (const id of task.assignees ?? []) {
        if (!assigneeIds.has(id)) {
          issues.push({ code: 'assignee-reference', path: `tasks[id=${task.id}].assignees`, message: 'Задача ссылается на неизвестного исполнителя' });
          break;
        }
      }
    }
    if (issues.length) return { ok: false, issues };
  }
  // Флаг сепаратора: файлы нового формата держат его явно — он каноничен.
  // Файлы без флага (все прежние версии) нормализуются правилом: дефис-имя
  // и ноль задач (включая архивные) делают сущность линией, задачи
  // блокируют превращение. Одно правило — на все справочники.
  const deriveSeparator = (name: string, flag: boolean | undefined, holdsTasks: boolean): boolean | undefined =>
    flag !== undefined ? flag : (isSeparatorName(name) && !holdsTasks ? true : undefined);
  for (const track of tracks) {
    const flag = deriveSeparator(track.name, track.separator, tasks.some((task) => task.trackId === track.id));
    if (flag) track.separator = true;
    else delete track.separator;
  }
  for (const tag of tags) {
    const flag = deriveSeparator(tag.name, tag.separator,
      tasks.some((task) => task.tags?.some((value) => value.toLowerCase() === tag.name.toLowerCase())));
    if (flag) tag.separator = true;
    else delete tag.separator;
  }
  for (const type of types) {
    const flag = deriveSeparator(type.name, type.separator,
      tasks.some((task) => task.type?.toLowerCase() === type.name.toLowerCase()));
    if (flag) type.separator = true;
    else delete type.separator;
  }
  for (const assignee of assignees) {
    const flag = deriveSeparator(assignee.name, assignee.separator,
      tasks.some((task) => task.assignees?.includes(assignee.id)));
    if (flag) assignee.separator = true;
    else delete assignee.separator;
  }
  const selections = decodeSelectionList(value.selections, new Set(tasks.map((task) => task.id)), '', issues);
  if (selections === null) return { ok: false, issues };
  return {
    ok: true,
    fragment: (rawFragment as BoardFragment) ?? 'board',
    board: {
      version: BOARD_VERSION,
      tracks,
      tasks,
      tags: dedupeTagNames(hasTagList ? tags : deriveTags(tasks)),
      types: dedupeTypeNames(types),
      assignees,
      // Поля появляются, только если были в документе: снимки без выборок
      // и без меты не обрастают пустыми значениями.
      ...(selections !== undefined ? { selections } : {}),
      ...(meta !== undefined ? { meta } : {}),
    },
  };
}