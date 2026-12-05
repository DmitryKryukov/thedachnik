import type { ITask, TaskCut } from '../types/task';
import type { ITrack } from '../types/track';
import type { ITag } from '../types/tag';
import type { IType } from '../types/type';
import type { IAssignee } from '../types/assignee';
import type { BoardFragment } from './boardCodec';
import type { BoardState, SelectionData } from '../domain/board/types';
import { CUT_NONE_KEY } from '../domain/cuts/keys';
import { matchesCut } from '../domain/cuts/membership';

/**
 * Файл-фрагмент: тот же v4-снимок доски, но собранный подграфом вокруг
 * задачи, колонки или колонки «Без …». Поле `fragment` задаёт семантику
 * импорта; треки задач кладутся в файл как контейнеры — кодек требует
 * ссылку `trackId`, а создавать их при импорте не обязательно.
 */
export interface BoardFragmentFile {
  fragment: BoardFragment;
  tracks: ITrack[];
  tasks: ITask[];
  tags: ITag[];
  types: IType[];
  assignees: IAssignee[];
  /** Выборки с членством, сузившимся до задач фрагмента. */
  selections: SelectionData[];
}

export type ColumnExportKind = 'track' | 'tag' | 'type' | 'assignee';

export type NoneExportCut = Exclude<TaskCut, 'track'>;

function collectTracks(tasks: ITask[], tracks: ITrack[]): ITrack[] {
  const ids = new Set(tasks.map((task) => task.trackId));
  const seen = new Set<string>();
  const result: ITrack[] = [];
  for (const track of tracks) {
    if (track.archived || seen.has(track.id) || !ids.has(track.id)) continue;
    seen.add(track.id);
    result.push(track);
  }
  return result;
}

function collectTags(tasks: ITask[], tags: ITag[]): ITag[] {
  const names = new Set<string>();
  for (const task of tasks) {
    for (const name of task.tags ?? []) names.add(name.toLowerCase());
  }
  const seen = new Set<string>();
  const result: ITag[] = [];
  for (const tag of tags) {
    const folded = tag.name.toLowerCase();
    if (tag.archived || tag.separator || seen.has(folded) || !names.has(folded)) continue;
    seen.add(folded);
    result.push(tag);
  }
  return result;
}

function collectTypes(tasks: ITask[], types: IType[]): IType[] {
  const names = new Set<string>();
  for (const task of tasks) {
    if (task.type) names.add(task.type.toLowerCase());
  }
  const seen = new Set<string>();
  const result: IType[] = [];
  for (const type of types) {
    const folded = type.name.toLowerCase();
    if (type.archived || type.separator || seen.has(folded) || !names.has(folded)) continue;
    seen.add(folded);
    result.push(type);
  }
  return result;
}

function collectAssignees(tasks: ITask[], assignees: IAssignee[]): IAssignee[] {
  const ids = new Set<string>();
  for (const task of tasks) {
    for (const id of task.assignees ?? []) ids.add(id);
  }
  const seen = new Set<string>();
  const result: IAssignee[] = [];
  for (const assignee of assignees) {
    if (assignee.archived || assignee.separator || seen.has(assignee.id) || !ids.has(assignee.id)) continue;
    seen.add(assignee.id);
    result.push(assignee);
  }
  return result;
}

// Выборки фрагмента: членство сужается до выгружаемых задач; выборки без
// них не выгружаются (пустые членства не размножаются при импорте).
const collectSelections = (tasks: ITask[], selections: SelectionData[]): SelectionData[] => {
  const ids = new Set(tasks.map((task) => task.id));
  return selections
    .map((selection) => ({ ...selection, taskIds: selection.taskIds.filter((taskId) => ids.has(taskId)) }))
    .filter((selection) => selection.taskIds.length > 0);
};

const subgraph = (board: BoardState, tasks: ITask[], extra: Partial<BoardFragmentFile> = {}): BoardFragmentFile => ({
  fragment: 'none',
  tracks: collectTracks(tasks, board.tracks),
  tasks,
  tags: collectTags(tasks, board.tags ?? []),
  types: collectTypes(tasks, board.types ?? []),
  assignees: collectAssignees(tasks, board.assignees ?? []),
  selections: collectSelections(tasks, board.selections ?? []),
  ...extra,
});

/** Фрагмент одной задачи: она сама плюс сущности, на которые ссылается. */
export function buildTaskFragment(board: BoardState, taskId: string): BoardFragmentFile | null {
  const task = board.tasks.find((item) => item.id === taskId && !item.archived);
  if (!task) return null;
  return { ...subgraph(board, [task]), fragment: 'task' };
}

/**
 * Фрагмент колонки: сущность колонки плюс все её неархивные задачи.
 * Для тега область глобальна — все задачи с тегом во всех треках,
 * включая закрытые и исключённые из разрезов (как буферные операции
 * «все задачи тега»). Пустая колонка даёт файл из одной сущности.
 * Треки задач включаются контейнерами для валидации кодека.
 */
export function buildColumnFragment(board: BoardState, kind: ColumnExportKind, identifier: string): BoardFragmentFile | null {
  if (kind === 'track') {
    const track = board.tracks.find((item) => item.id === identifier && !item.archived && !item.separator);
    if (!track) return null;
    const tasks = board.tasks.filter((task) => !task.archived && task.trackId === track.id);
    return { ...subgraph(board, tasks, { tracks: [track] }), fragment: 'track' };
  }
  if (kind === 'tag') {
    const folded = identifier.toLowerCase();
    const tag = (board.tags ?? []).find((item) => !item.archived && !item.separator && item.name.toLowerCase() === folded);
    if (!tag) return null;
    const tasks = board.tasks.filter((task) => !task.archived &&
      (task.tags ?? []).some((value) => value.toLowerCase() === folded));
    const otherTags = collectTags(tasks, board.tags ?? []).filter((item) => item !== tag);
    return { ...subgraph(board, tasks, { tags: [tag, ...otherTags] }), fragment: 'tag' };
  }
  if (kind === 'type') {
    const folded = identifier.toLowerCase();
    const type = (board.types ?? []).find((item) => !item.archived && !item.separator && item.name.toLowerCase() === folded);
    if (!type) return null;
    const tasks = board.tasks.filter((task) => !task.archived && task.type?.toLowerCase() === folded);
    const otherTypes = collectTypes(tasks, board.types ?? []).filter((item) => item !== type);
    return { ...subgraph(board, tasks, { types: [type, ...otherTypes] }), fragment: 'type' };
  }
  const assignee = (board.assignees ?? []).find((item) => item.id === identifier && !item.archived && !item.separator);
  if (!assignee) return null;
  const tasks = board.tasks.filter((task) => !task.archived && (task.assignees ?? []).includes(assignee.id));
  const otherAssignees = collectAssignees(tasks, board.assignees ?? []).filter((item) => item !== assignee);
  return { ...subgraph(board, tasks, { assignees: [assignee, ...otherAssignees] }), fragment: 'assignee' };
}

/**
 * Фрагмент колонки «Без …»: только задачи без значения разреза (глобально)
 * плюс сущности, на которые они ссылаются. Сущности колонки нет — при
 * импорте задачи сами падают в «Без …» по своим данным.
 */
export function buildNoneFragment(board: BoardState, cut: NoneExportCut): BoardFragmentFile {
  const tasks = board.tasks.filter((task) => !task.archived && matchesCut(task, cut, CUT_NONE_KEY));
  return { ...subgraph(board, tasks), fragment: 'none' };
}
