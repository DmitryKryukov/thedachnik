import type { BoardState } from '../domain/board/types';
import { parseBoardDetailed, serializeBoard } from './boardStorage';
import { decodeBoardDocument } from './boardCodec';
import { allowStorageWrites, protectStorageKey, readStorageValue, writeStorageValue } from './storageAdapter';
import { seedTypes } from './typeSeed';
import { seedAssignees } from './assigneeSeed';

export const BOARD_STORAGE_KEY = 'dk_board';
export interface BoardLoadResult { board: BoardState; error?: unknown; migrated: boolean }
// Чистая доска стартует с базовым словарём типов (сид одноразовый:
// применяется при создании снимка, а не при каждом запуске).
const emptyBoard = (): BoardState => ({ tracks: [], tasks: [], tags: [], types: seedTypes(), assignees: seedAssignees() });

function failed(error: unknown): BoardLoadResult {
  protectStorageKey(BOARD_STORAGE_KEY, error);
  return { board: emptyBoard(), error, migrated: false };
}

export function loadBoard(): BoardLoadResult {
  const current = readStorageValue(BOARD_STORAGE_KEY);
  if (!current.ok) return failed(current.error);
  if (current.value !== null) {
    const decoded = parseBoardDetailed(current.value);
    if (!decoded.ok) return failed(decoded.issues);
    allowStorageWrites(BOARD_STORAGE_KEY);
    return { board: decoded.board, migrated: false };
  }
  const tracks = readStorageValue('dk_tracks');
  const tasks = readStorageValue('tasks');
  if (!tracks.ok || !tasks.ok) return failed(!tracks.ok ? tracks.error : !tasks.ok ? tasks.error : undefined);
  try {
    const trackRecords: unknown = tracks.value === null ? [] : JSON.parse(tracks.value);
    const taskRecords: unknown = tasks.value === null ? [] : JSON.parse(tasks.value);
    const decoded = decodeBoardDocument({ version: 1, tracks: trackRecords, tasks: taskRecords });
    // Migration uses exactly the same schema as import. Invalid legacy data
    // stays in its original keys; an explicit import may recover this session.
    if (!decoded.ok) return failed(decoded.issues);
    allowStorageWrites(BOARD_STORAGE_KEY);
    return { board: decoded.board, migrated: tracks.value !== null || tasks.value !== null };
  } catch (error) {
    return failed(error);
  }
}

export function saveBoard(board: BoardState, recover = false) {
  if (recover) allowStorageWrites(BOARD_STORAGE_KEY);
  return writeStorageValue(BOARD_STORAGE_KEY, serializeBoard(board.tracks, board.tasks, board.tags, board.types, board.assignees));
}
