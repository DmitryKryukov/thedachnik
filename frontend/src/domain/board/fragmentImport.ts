import type { ITask } from '../../types/task';
import type { ITrack } from '../../types/track';
import type { BoardData, BoardFragment } from '../../utils/boardCodec';
import { ensureTagEntities } from './tagCommands';
import { ensureTypeEntities } from './typeCommands';
import { ensureAssigneeEntities } from './assigneeCommands';
import { cloneTask, taskCommands } from './taskCommands';
import type { BoardState, BoardUpdate } from './types';

// Имя трека — идентичность для сопоставления при импорте: сверяемся
// без учёта регистра, как теги и типы.
const sameName = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();

const hasActiveTrack = (board: BoardState) =>
  board.tracks.some((track) => !track.archived && !track.separator);

/**
 * Трек-приёмник задачи: трек файла — контейнер, не сущность для создания.
 * Ищем активный трек доски с тем же именем; не нашли — первый активный
 * (правило «трек-приёмник задачи из секции»).
 */
function resolveTrackId(board: BoardState, fileTrack: ITrack | undefined): string {
  const active = board.tracks.filter((track) => !track.archived && !track.separator);
  if (fileTrack) {
    const found = active.find((track) => sameName(track.name, fileTrack.name));
    if (found) return found.id;
  }
  return active[0]?.id ?? '';
}

/** Копия задачи с новым id и целевым треком; архивное состояние не переносится. */
function importTask(task: ITask, trackId: string): ITask {
  const next = cloneTask(task, crypto.randomUUID());
  next.trackId = trackId;
  delete next.archived;
  return next;
}

/**
 * Справочник файла обязан оказаться на доске-приёмнике: теги и типы
 * матчятся по имени без учёта регистра (переиспользуются или создаются
 * с файловым оформлением), исполнители — по id. После этого все ссылки
 * задач файла (имена тегов, тип, id исполнителей) разрешаются на доске.
 */
function ensureFileDictionary(board: BoardState, file: Omit<BoardData, 'version'>): BoardState {
  const tags = (file.tags ?? []).filter((tag) => !tag.archived && !tag.separator);
  const types = (file.types ?? []).filter((type) => !type.archived && !type.separator);
  const assignees = (file.assignees ?? []).filter((assignee) => !assignee.archived && !assignee.separator);
  let next = ensureTagEntities(board, tags.map((tag) => tag.name), tags);
  next = ensureTypeEntities(next, types.map((type) => type.name), types);
  next = ensureAssigneeEntities(next, assignees);
  return next;
}

/** Импортированные задачи — в начало своих колонок одной пачкой (как вставка). */
function applyImportedTasks(board: BoardState, tasks: ITask[]): BoardState {
  if (!tasks.length) return board;
  return taskCommands.add(tasks)(board);
}

/**
 * Фрагмент-задача: новая задача (новый id) в трек с тем же именем,
 * иначе в первый активный; трек из файла не создаётся.
 */
function importTaskFragment(file: Omit<BoardData, 'version'>): BoardUpdate {
  return (board) => {
    const task = file.tasks[0];
    if (!task) return board;
    const next = ensureFileDictionary(board, file);
    const trackId = resolveTrackId(next, file.tracks.find((track) => track.id === task.trackId));
    if (!trackId) return board;
    return applyImportedTasks(next, [importTask(task, trackId)]);
  };
}

/**
 * Фрагмент-трек: трек матчится по имени (переиспользуется) или создаётся
 * в конце ленты с новым id — флаг сепаратора и оформление переносятся
 * из файла канонично. Задачи получают новые id и ложатся в начало
 * колонки в исходном порядке.
 */
function importTrackFragment(file: Omit<BoardData, 'version'>): BoardUpdate {
  return (board) => {
    const fileTrack = file.tracks[0];
    if (!fileTrack) return board;
    let next = ensureFileDictionary(board, file);
    const existing = next.tracks.find((track) => !track.archived && !track.separator &&
      sameName(track.name, fileTrack.name));
    let trackId: string;
    if (existing) {
      trackId = existing.id;
    } else {
      trackId = crypto.randomUUID();
      const created: ITrack = { ...structuredClone(fileTrack), id: trackId };
      delete created.archived;
      next = { ...next, tracks: [...next.tracks, created] };
    }
    if (!file.tasks.length) return next;
    if (!hasActiveTrack(next)) return board;
    return applyImportedTasks(next, file.tasks.map((task) => importTask(task, trackId)));
  };
}

/**
 * Фрагмент колонки тега/типа/исполнителя и колонки «Без …»: задачи
 * получают новые id; чей трек (по имени файла) нашёлся на доске — едут
 * туда, остальные — в первый активный; треки файла не создаются.
 * Сущность пустой колонки создаётся справочником даже без задач.
 */
function importTasksFragment(file: Omit<BoardData, 'version'>): BoardUpdate {
  return (board) => {
    const next = ensureFileDictionary(board, file);
    if (!file.tasks.length) return next;
    if (!hasActiveTrack(next)) return board;
    const trackIds = new Map(file.tracks.map((track) => [track.id, resolveTrackId(next, track)]));
    const tasks = file.tasks.map((task) => importTask(task, trackIds.get(task.trackId) ?? ''));
    if (tasks.some((task) => !task.trackId)) return board;
    return applyImportedTasks(next, tasks);
  };
}

/**
 * Импорт фрагмента в текущую доску: одна операция — один undo-поинт.
 * Замена доски целиком (`board`) живёт в useBoardTransfer и сюда
 * не попадает. Версия файла импорту не важна — берутся только сущности.
 */
export function importFragment(file: Omit<BoardData, 'version'>, fragment: BoardFragment): BoardUpdate {
  switch (fragment) {
    case 'task': return importTaskFragment(file);
    case 'track': return importTrackFragment(file);
    case 'tag': case 'type': case 'assignee': case 'none': return importTasksFragment(file);
    default: return (board) => board;
  }
}
