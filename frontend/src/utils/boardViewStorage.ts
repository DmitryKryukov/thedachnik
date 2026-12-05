import {
  TaskDraft,
  TaskStatus,
  TaskType,
  TASK_PRIORITIES,
  TASK_CUTS,
  TASK_TYPES,
  TaskCut,
  TaskPriority,
} from '../types/task';
import { normalizeTagList } from './tags';

/**
 * Вид доски — раздельно на каждую доску: разрез, показ завершённых, поиск,
 * фильтр статуса, черновик новой задачи, активная выборка и её вкладка.
 * Один снимок-карта `dk_board_view` с записью на каждую доску; глобальные
 * настройки сюда не входят.
 */
const BOARD_VIEW_STORAGE_KEY = 'dk_board_view';
export { BOARD_VIEW_STORAGE_KEY };

// Ключи до разделения вида по доскам: сворачиваются в запись активной доски
// один раз, при первом чтении карты.
const LEGACY_CUT_STORAGE_KEY = 'dk_cut';
const LEGACY_HIDE_COMPLETED_STORAGE_KEY = 'dk_hide_completed';
const LEGACY_DRAFT_STORAGE_KEY = 'dk_new_task_draft';
// Вкладка выборки персистилась глобально до разделения вида по доскам.
const LEGACY_SELECTION_TAB_KEY = 'dk_selection_tab';

export type SelectionTab = 'scope' | 'tasks';

export interface BoardViewPrefs {
  cut?: TaskCut;
  hideCompleted?: boolean;
  searchQuery?: string;
  status?: TaskStatus | '';
  draft?: TaskDraft | null;
  /** Активная выборка (спринт); `null` — вид «Вся доска». */
  selectionId?: string | null;
  /** Вкладка активной выборки: скоуп-режим или стандартная доска задач. */
  selectionTab?: SelectionTab;
}

type BoardViewMap = Record<string, BoardViewPrefs>;

function isTaskType(value: unknown): value is TaskType {
  return typeof value === 'string' && (TASK_TYPES as readonly string[]).includes(value);
}

function isTaskPriority(value: unknown): value is TaskPriority {
  return typeof value === 'string' && (TASK_PRIORITIES as readonly string[]).includes(value);
}

function isTaskCut(value: unknown): value is TaskCut {
  return typeof value === 'string' && (TASK_CUTS as readonly string[]).includes(value);
}

function isTaskStatus(value: unknown): value is TaskStatus | '' {
  return value === '' || (typeof value === 'string' && (Object.values(TaskStatus) as string[]).includes(value));
}

/** Черновик новой задачи: тот же разбор, что был в newTaskDraftStorage. */
function parseTaskDraft(raw: unknown): TaskDraft | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const draft = raw as Partial<TaskDraft> & { assignee?: unknown };
  if (typeof draft.title !== 'string') return null;
  // `assignees` — массив идентификаторов сущностей исполнителей,
  // `assignee` — legacy (одно имя); принимаем его, чтобы черновик,
  // сохранённый до мультивыбора, не потерялся.
  const ids = Array.isArray(draft.assignees)
    ? draft.assignees.filter((id): id is string => typeof id === 'string' && Boolean(id))
    : [];
  const legacyAssignee = typeof draft.assignee === 'string' ? draft.assignee : null;
  const tags = normalizeTagList(
    Array.isArray(draft.tags) ? draft.tags.filter((tag): tag is string => typeof tag === 'string') : [],
  );
  return {
    title: draft.title,
    description: typeof draft.description === 'string' ? draft.description : '',
    type: isTaskType(draft.type) ? draft.type : undefined,
    priority: isTaskPriority(draft.priority) ? draft.priority : undefined,
    assignees: ids.length ? ids : legacyAssignee ? [legacyAssignee] : [],
    ...(tags.length ? { tags } : {}),
    ...(typeof draft.trackId === 'string' && draft.trackId ? { trackId: draft.trackId } : {}),
  };
}

function normalizePrefs(raw: unknown): BoardViewPrefs {
  if (typeof raw !== 'object' || raw === null) return {};
  const value = raw as Record<string, unknown>;
  const prefs: BoardViewPrefs = {};
  if (isTaskCut(value.cut)) prefs.cut = value.cut;
  if (typeof value.hideCompleted === 'boolean') prefs.hideCompleted = value.hideCompleted;
  if (typeof value.searchQuery === 'string') prefs.searchQuery = value.searchQuery;
  if (isTaskStatus(value.status)) prefs.status = value.status;
  if (value.draft !== undefined) prefs.draft = parseTaskDraft(value.draft);
  // Активная выборка: строка (id) или явный null «Вся доска».
  if (typeof value.selectionId === 'string' && value.selectionId) prefs.selectionId = value.selectionId;
  else if (value.selectionId === null) prefs.selectionId = null;
  if (value.selectionTab === 'scope' || value.selectionTab === 'tasks') prefs.selectionTab = value.selectionTab;
  return prefs;
}

function readMap(boardIdForLegacy: string): BoardViewMap {
  try {
    const raw = localStorage.getItem(BOARD_VIEW_STORAGE_KEY);
    if (raw !== null) {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed === 'object' && parsed !== null) {
        const map: BoardViewMap = {};
        for (const [id, prefs] of Object.entries(parsed)) map[id] = normalizePrefs(prefs);
        return map;
      }
      return {};
    }
    // Ключа карты ещё нет — переносим legacy-вид на активную доску и сразу
    // персистим: иначе каждая следующая доска «перетянет» старые ключи на себя.
    const migrated = migrateLegacyPrefs(boardIdForLegacy);
    writeMap(migrated);
    return migrated;
  } catch (error) {
    console.error('Ошибка чтения вида досок из localStorage:', error);
    return {};
  }
}

/**
 * Перенос прежних глобальных ключей вида в запись активной доски —
 * один раз, при первом чтении карты. Legacy-ключи не удаляются: их
 * перезапись не требуется, читаются они только здесь.
 */
function migrateLegacyPrefs(boardId: string): BoardViewMap {
  const prefs: BoardViewPrefs = {};
  try {
    const cut = localStorage.getItem(LEGACY_CUT_STORAGE_KEY);
    if (isTaskCut(cut)) prefs.cut = cut;
    if (localStorage.getItem(LEGACY_HIDE_COMPLETED_STORAGE_KEY) === 'true') prefs.hideCompleted = true;
    const legacyTab = localStorage.getItem(LEGACY_SELECTION_TAB_KEY);
    if (legacyTab === 'scope' || legacyTab === 'tasks') prefs.selectionTab = legacyTab;
    const draftRaw = localStorage.getItem(LEGACY_DRAFT_STORAGE_KEY);
    if (draftRaw) {
      try {
        const draft = parseTaskDraft(JSON.parse(draftRaw));
        if (draft) prefs.draft = draft;
      } catch { /* повреждённый черновик не переносим */ }
    }
  } catch (error) {
    console.error('Ошибка переноса вида доски из localStorage:', error);
  }
  return { [boardId]: prefs };
}

function writeMap(map: BoardViewMap): void {
  try {
    localStorage.setItem(BOARD_VIEW_STORAGE_KEY, JSON.stringify(map));
  } catch (error) {
    console.error('Ошибка сохранения вида досок в localStorage:', error);
  }
}

export function loadBoardView(boardId: string): BoardViewPrefs {
  return readMap(boardId)[boardId] ?? {};
}

export function saveBoardView(boardId: string, patch: Partial<BoardViewPrefs>): void {
  const map = readMap(boardId);
  map[boardId] = { ...map[boardId], ...patch };
  writeMap(map);
}

export function loadBoardDraft(boardId: string): TaskDraft | null {
  return loadBoardView(boardId).draft ?? null;
}

export function saveBoardDraft(boardId: string, draft: TaskDraft): void {
  saveBoardView(boardId, { draft: { ...draft, tags: normalizeTagList(draft.tags ?? []) } });
}

export function clearBoardDraft(boardId: string): void {
  saveBoardView(boardId, { draft: null });
}
