// Реестр досок пользователя — документ версии 5 (то, что хранит и шлёт
// сервер: см. backend BoardSerializer). Документ держит активную доску и
// список досок, у каждой — собственное содержимое (треки/задачи/теги/типы/
// исполнители — те же сущности v4) и выборки (упорядоченный набор задач).
// Содержимое доски проходит прежнюю валидацию/миграцию v4 посредством
// decodeBoardDocument — правила канонизации не дублируются.
import type { ITask } from '../types/task';
import type { ITrack } from '../types/track';
import type { ITag } from '../types/tag';
import type { IType } from '../types/type';
import type { IAssignee } from '../types/assignee';
import { TRACK_COLORS, TRACK_ICONS, type TrackColor, type TrackIcon } from '../types/track';
import { decodeBoardDocument, decodeSelectionList, type BoardIssue } from './boardCodec';
import { isPlainTask } from './taskCodec';
import { isValidKey } from './deepLink';

export const REGISTRY_VERSION = 5;

/** Выборка (спринт) доски: мета и упорядоченное членство задач. */
export interface SelectionData {
  id: string;
  name: string;
  color?: TrackColor;
  icon?: TrackIcon;
  taskIds: string[];
}

/** Доска целиком: мета (реестр) + содержимое + выборки. */
export interface BoardEntry {
  id: string;
  name: string;
  color?: TrackColor;
  icon?: TrackIcon;
  /**
   * Ключи deep links (назначает сервер, клиент хранит как есть):
   * `code`/`number` — части ключа доски, `key` — готовый ключ (`DIZ-2`).
   */
  code?: string;
  number?: number;
  key?: string;
  tracks: ITrack[];
  tasks: ITask[];
  tags: ITag[];
  types: IType[];
  assignees: IAssignee[];
  selections: SelectionData[];
}

/** Документ реестра: активная доска и порядок досок пользователя. */
export interface RegistryData {
  version: number;
  activeBoardId: string;
  boards: BoardEntry[];
}

export interface RegistryParseResult {
  ok: boolean;
  registry?: RegistryData;
  issues?: BoardIssue[];
}

/** Имя доски, созданной из одиночного v1–v4-снимка (легаси-миграция). */
export const LEGACY_BOARD_NAME = 'Задачи';
/** Идентификатор и иконка доски по умолчанию (контракт пустого реестра). */
export const DEFAULT_BOARD_ID = 'board-default';
export const DEFAULT_BOARD_ICON: TrackIcon = 'task-list';
/** Иконка новой выборки по умолчанию. */
export const DEFAULT_SELECTION_ICON: TrackIcon = 'sprint';

// Мета доски/выборки проходит те же проверки, что и на сервере (TrackSerializer):
// обязательное имя и белые списки иконок/цветов — иначе клиент сервера
// отверг бы документ целиком.
function parseEntityMeta(
  raw: Record<string, unknown>,
  path: string,
  kind: 'board' | 'selection',
): { ok: true; value: { name: string; icon?: TrackIcon; color?: TrackColor } } | { ok: false; issue: BoardIssue } {
  const name = raw.name;
  if (typeof name !== 'string' || !name.trim()) {
    return { ok: false, issue: { code: kind, path: `${path}.name`, message: kind === 'board' ? 'У доски должно быть имя' : 'У выборки должно быть имя' } };
  }
  const icon = raw.icon;
  if (icon !== undefined && (typeof icon !== 'string' || !TRACK_ICONS.includes(icon as TrackIcon))) {
    return { ok: false, issue: { code: kind, path: `${path}.icon`, message: 'Неизвестная иконка' } };
  }
  const color = raw.color;
  if (color !== undefined && (typeof color !== 'string' || !TRACK_COLORS.includes(color as TrackColor))) {
    return { ok: false, issue: { code: kind, path: `${path}.color`, message: 'Неизвестный цвет' } };
  }
  return {
    ok: true,
    value: {
      name: name.trim(),
      ...(icon !== undefined ? { icon: icon as TrackIcon } : {}),
      ...(color !== undefined ? { color: color as TrackColor } : {}),
    },
  };
}

export function createBoardEntry(id: string, name: string): BoardEntry {
  return { id, name, tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [] };
}

/**
 * Ключи deep links доски в документе: опциональны (назначает сервер),
 * неверные значения игнорируются — доска остаётся рабочей, просто без URL.
 */
function parseBoardKeys(raw: Record<string, unknown>): Pick<BoardEntry, 'code' | 'number' | 'key'> {
  return {
    ...(typeof raw.code === 'string' && raw.code ? { code: raw.code } : {}),
    ...(typeof raw.number === 'number' && Number.isInteger(raw.number) ? { number: raw.number } : {}),
    ...(typeof raw.key === 'string' && raw.key && isValidKey(raw.key) ? { key: raw.key } : {}),
  };
}

/**
 * Декод документа: v5 — реестр, v1–v4 — одиночная доска (миграция в
 * реестр с одной доской «Задачи» и пустым списком выборок). Содержимое
 * каждой доски проходит прежний пайплайн v4 (миграции сидов, дедуп имён,
 * деривация сепараторов).
 */
export function decodeRegistryDocument(value: unknown): RegistryParseResult {
  if (!isPlainTask(value)) {
    return { ok: false, issues: [{ code: 'structure', path: '', message: 'Документ должен быть объектом' }] };
  }

  // Легаси: одиночный снимок v1–v4 (включая фрагменты) заворачивается в
  // реестр с одной доской. Фрагментная семантика файла остаётся прежней —
  // её обрабатывает вызывающая сторона (boardFragment).
  if (value.version !== REGISTRY_VERSION) {
    const legacy = decodeBoardDocument(value);
    if (!legacy.ok) return legacy;
    const { version: _version, ...content } = legacy.board;
    void _version;
    const board: BoardEntry = {
      id: DEFAULT_BOARD_ID,
      name: LEGACY_BOARD_NAME,
      icon: DEFAULT_BOARD_ICON,
      ...content,
      selections: [],
    };
    return { ok: true, registry: { version: REGISTRY_VERSION, activeBoardId: board.id, boards: [board] } };
  }

  const rawBoards = value.boards;
  if (!Array.isArray(rawBoards)) {
    return { ok: false, issues: [{ code: 'structure', path: 'boards', message: 'Реестр досок должен быть массивом' }] };
  }

  const issues: BoardIssue[] = [];
  const boards: BoardEntry[] = [];
  const seenBoardIds = new Set<string>();

  rawBoards.forEach((rawBoard: unknown, index: number) => {
    const path = `boards[${index}]`;
    if (!isPlainTask(rawBoard)) {
      issues.push({ code: 'structure', path, message: 'Доска должна быть объектом' });
      return;
    }
    const id = rawBoard.id;
    if (typeof id !== 'string' || !id) {
      issues.push({ code: 'board', path: `${path}.id`, message: 'У доски должен быть идентификатор' });
      return;
    }
    if (seenBoardIds.has(id)) {
      issues.push({ code: 'duplicate-id', path: `${path}.id`, message: 'Повторяющийся идентификатор доски' });
      return;
    }
    const meta = parseEntityMeta(rawBoard, path, 'board');
    if (!meta.ok) {
      issues.push(meta.issue);
      return;
    }
    seenBoardIds.add(id);

    // Содержимое доски — прежний v4-пайплайн (версия 4 = без сидов и
    // миграций имён: документ v5 уже каноничен).
    const content = decodeBoardDocument({ ...rawBoard, version: 4, tracks: rawBoard.tracks ?? [], tasks: rawBoard.tasks ?? [] });
    if (!content.ok) {
      issues.push(...content.issues.map((issue) => ({ ...issue, path: path + (issue.path ? `.${issue.path}` : '') })));
      return;
    }

    // Выборки — общий хелпер кодека (фрагменты и реестр: правила одни).
    const taskIds = new Set(content.board.tasks.map((task) => task.id));
    const selections = decodeSelectionList(rawBoard.selections, taskIds, path, issues);
    if (selections === null) return;

    boards.push({
      id,
      ...parseBoardKeys(rawBoard),
      ...meta.value,
      ...content.board,
      selections: selections ?? [],
    });
  });

  if (issues.length) return { ok: false, issues };

  const activeRaw = value.activeBoardId;
  const activeBoardId = typeof activeRaw === 'string' && seenBoardIds.has(activeRaw)
    ? activeRaw
    : (boards[0]?.id ?? '');

  return { ok: true, registry: { version: REGISTRY_VERSION, activeBoardId, boards } };
}

/** Кодирование реестра в документ v5 (форма серверного снимка). */
export function encodeRegistryDocument(registry: RegistryData): RegistryData {
  return {
    version: REGISTRY_VERSION,
    activeBoardId: registry.boards.some((board) => board.id === registry.activeBoardId)
      ? registry.activeBoardId
      : (registry.boards[0]?.id ?? ''),
    boards: registry.boards.map((board) => ({
      id: board.id,
      name: board.name,
      ...(board.color ? { color: board.color } : {}),
      ...(board.icon ? { icon: board.icon } : {}),
      // Ключи deep links переживают кэш localStorage: без них ссылки
      // пропадали бы при каждом перезапуске (сервер их не перечитывает).
      ...(board.code ? { code: board.code } : {}),
      ...(board.number ? { number: board.number } : {}),
      ...(board.key ? { key: board.key } : {}),
      tracks: board.tracks,
      tasks: board.tasks,
      tags: board.tags,
      types: board.types,
      assignees: board.assignees,
      selections: board.selections.map((selection) => ({
        id: selection.id,
        name: selection.name,
        ...(selection.color ? { color: selection.color } : {}),
        ...(selection.icon ? { icon: selection.icon } : {}),
        taskIds: selection.taskIds,
      })),
    })),
  };
}
