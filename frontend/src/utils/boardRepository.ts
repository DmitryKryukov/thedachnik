import type { BoardState } from '../domain/board/types';
import { parseBoardDetailed, serializeBoard } from './boardStorage';
import { decodeBoardDocument } from './boardCodec';
import { allowStorageWrites, protectStorageKey, readStorageValue, removeStorageValue, writeStorageValue } from './storageAdapter';
import { seedTypes } from './typeSeed';
import { seedAssignees } from './assigneeSeed';
import { apiGet, apiPut } from './api';
import { sessionUserName } from './sessionUser';

export const BOARD_STORAGE_KEY = 'dk_board';
export interface BoardLoadResult { board: BoardState; error?: unknown; migrated: boolean }

// Кэш доски скоупится по имени сессии: у каждого пользователя свой кэш,
// чтобы вход второго пользователя в том же браузере не переписывал
// и не пересылал чужой кэш.
const boardCacheKey = (userName: string): string => `dk_board:${userName}`;

// Чистая доска стартует с базовым словарём типов (сид одноразовый:
// применяется при создании снимка, а не при каждом запуске).
const emptyBoard = (): BoardState => ({ tracks: [], tasks: [], tags: [], types: seedTypes(), assignees: seedAssignees() });

const SYNC_DEBOUNCE_MS = 500;

let pendingSyncBoard: BoardState | null = null;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
const syncErrorListeners = new Set<(error: unknown) => void>();

/** Подписка на ошибки фоновой синхронизации PUT (вызывается с новой ошибкой на каждый сбой). */
export function onSyncError(listener: (error: unknown) => void): () => void {
  syncErrorListeners.add(listener);
  return () => {
    syncErrorListeners.delete(listener);
  };
}

function dispatchSyncError(error: unknown): void {
  syncErrorListeners.forEach((listener) => listener(error));
}

function pushBoard(board: BoardState, keepalive = false): Promise<void> {
  // serializeBoard возвращает строку для хранилища; телом PUT должен быть
  // сам документ — иначе request() закодирует строку вторым слоем JSON.
  const payload = JSON.parse(serializeBoard(board.tracks, board.tasks, board.tags, board.types, board.assignees));
  return apiPut('/board', payload, keepalive)
    .then(() => undefined)
    .catch((error: unknown) => {
      dispatchSyncError(error);
    });
}

function scheduleSync(board: BoardState): void {
  pendingSyncBoard = board;
  if (syncTimer !== null) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    const queued = pendingSyncBoard;
    pendingSyncBoard = null;
    if (queued) void pushBoard(queued);
  }, SYNC_DEBOUNCE_MS);
}

/** Немедленная отправка отложенного снимка (импорт/восстановление). */
export async function flushBoardSync(): Promise<void> {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const queued = pendingSyncBoard;
  pendingSyncBoard = null;
  if (queued) await pushBoard(queued);
}

// Отложенный снимок уходит при закрытии/скрытии вкладки keepalive-запросом:
// перезагрузка страницы и мгновенное закрытие не теряют последние правки
// (500ms дебаунса — единственное окно потери).
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  const flushOnHide = () => {
    if (syncTimer === null && pendingSyncBoard === null) return;
    const queued = pendingSyncBoard;
    pendingSyncBoard = null;
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    if (queued) void pushBoard(queued, true);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnHide();
  });
  window.addEventListener('pagehide', flushOnHide);
}

function failed(key: string, error: unknown): BoardLoadResult {
  protectStorageKey(key, error);
  return { board: emptyBoard(), error, migrated: false };
}

const isEmptyDocument = (document: Record<string, unknown>): boolean =>
  ['tracks', 'tasks', 'tags', 'types', 'assignees'].every((key) => {
    const value = document[key];
    return !Array.isArray(value) || value.length === 0;
  });

/**
 * Первый вход: на пустом сервере локальный снимок заливается наверх.
 * Кэш скоупится по имени; нескоупленный legacy — v4-снимок `dk_board`
 * или пара `dk_tracks`+`tasks` (формат до появления снимка) — читается
 * один раз и удаляется: его подхватывает первый вошедший пользователь.
 */
function pickLocalBoard(userName: string | null): { board: BoardState; fromScoped: boolean } | null {
  const scopedKey = userName ? boardCacheKey(userName) : null;
  if (scopedKey) {
    const scoped = readStorageValue(scopedKey);
    if (scoped.ok && scoped.value !== null) {
      const decoded = parseBoardDetailed(scoped.value);
      if (decoded.ok) return { board: decoded.board, fromScoped: true };
    }
  }
  const legacy = readStorageValue(BOARD_STORAGE_KEY);
  if (legacy.ok && legacy.value !== null) {
    const decoded = parseBoardDetailed(legacy.value);
    if (decoded.ok) {
      removeStorageValue(BOARD_STORAGE_KEY);
      return { board: decoded.board, fromScoped: false };
    }
  }
  const legacyBoard = readLegacyBoardPair();
  if (legacyBoard !== null) {
    removeStorageValue('dk_tracks');
    removeStorageValue('tasks');
    return { board: legacyBoard, fromScoped: false };
  }
  return null;
}

/** Legacy-пара `dk_tracks`+`tasks` декодируется как снимок версии 1. */
function readLegacyBoardPair(): BoardState | null {
  const tracks = readStorageValue('dk_tracks');
  const tasks = readStorageValue('tasks');
  if (!tracks.ok || !tasks.ok) return null;
  // Нет ни одного ключа — нет и legacy-контента: пустые массивы не доска.
  if (tracks.value === null && tasks.value === null) return null;
  try {
    const trackRecords: unknown = tracks.value === null ? [] : JSON.parse(tracks.value);
    const taskRecords: unknown = tasks.value === null ? [] : JSON.parse(tasks.value);
    const decoded = decodeBoardDocument({ version: 1, tracks: trackRecords, tasks: taskRecords });
    return decoded.ok ? decoded.board : null;
  } catch {
    return null;
  }
}

/**
 * Загрузка доски — единственный promise на сессию: StrictMode и повторные
 * монтирования не должны гонкой двух claim затирать подхваченный legacy
 * пустым сервером. Сброс — при выходе из сессии (resetBoardLoad).
 */
let loadState: { user: string | null; promise: Promise<BoardLoadResult> } | null = null;

export function resetBoardLoad(): void {
  loadState = null;
}

export function loadBoard(): Promise<BoardLoadResult> {
  const user = sessionUserName();
  if (loadState && loadState.user === user) return loadState.promise;
  loadState = { user, promise: performLoad(user) };
  return loadState.promise;
}

/** Загрузка доски: сервер авторитетен; пустой сервер ← локальный снимок; недоступный сервер → кэш. */
async function performLoad(user: string | null): Promise<BoardLoadResult> {
  const userName = user;
  const scopedKey = userName ? boardCacheKey(userName) : null;

  let serverDocument: Record<string, unknown>;
  try {
    const payload = (await apiGet('/board')) as unknown;
    if (typeof payload !== 'object' || payload === null) {
      return failed(scopedKey ?? BOARD_STORAGE_KEY, new Error('board response is not an object'));
    }
    serverDocument = payload as Record<string, unknown>;
  } catch (networkError) {
    // Сервер недоступен — работаем из кэша и показываем баннер.
    const scopedKeyRead = scopedKey ? readStorageValue(scopedKey) : null;
    if (scopedKeyRead?.ok && scopedKeyRead.value !== null) {
      const decoded = parseBoardDetailed(scopedKeyRead.value);
      if (decoded.ok) return { board: decoded.board, error: networkError, migrated: false };
      return failed(scopedKey ?? BOARD_STORAGE_KEY, decoded.issues);
    }
    const legacy = readStorageValue(BOARD_STORAGE_KEY);
    if (legacy.ok && legacy.value !== null) {
      const decoded = parseBoardDetailed(legacy.value);
      if (decoded.ok) return { board: decoded.board, error: networkError, migrated: false };
    }
    const legacyBoard = readLegacyBoardPair();
    if (legacyBoard !== null) return { board: legacyBoard, error: networkError, migrated: false };
    return failed(scopedKey ?? BOARD_STORAGE_KEY, networkError);
  }

  if (isEmptyDocument(serverDocument)) {
    const local = pickLocalBoard(userName);
    if (local) {
      const payload = serializeBoard(local.board.tracks, local.board.tasks, local.board.tags, local.board.types, local.board.assignees);
      await pushBoard(local.board);
      if (scopedKey) {
        const saved = writeStorageValue(scopedKey, payload);
        if (!saved.ok) return { board: local.board, error: saved.error, migrated: false };
      }
      return { board: local.board, migrated: !local.fromScoped };
    }
  }

  const decoded = decodeBoardDocument(serverDocument);
  if (!decoded.ok) return failed(scopedKey ?? BOARD_STORAGE_KEY, decoded.issues);
  const board = isEmptyDocument(serverDocument) ? emptyBoard() : decoded.board;

  // Сервер выигрывает: кэш перезаписывается серверным снимком.
  if (scopedKey) {
    const saved = writeStorageValue(scopedKey, serializeBoard(board.tracks, board.tasks, board.tags, board.types, board.assignees));
    if (!saved.ok) return { board, error: saved.error, migrated: false };
  }
  return { board, migrated: false };
}

export function saveBoard(board: BoardState, recover = false) {
  const userName = sessionUserName();
  let saved: { ok: true } | { ok: false; error: unknown } = { ok: true };
  if (userName) {
    const cacheKey = boardCacheKey(userName);
    // Явное восстановление (импорт) снимает защиту битого ключа.
    if (recover) allowStorageWrites(cacheKey);
    saved = writeStorageValue(cacheKey, serializeBoard(board.tracks, board.tasks, board.tags, board.types, board.assignees));
  }
  if (saved.ok) {
    scheduleSync(board);
    if (recover) void flushBoardSync();
  }
  return saved;
}
