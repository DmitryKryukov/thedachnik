import type { BoardState } from '../domain/board/types';
import { decodeBoardDocument } from './boardCodec';
import {
  createBoardEntry,
  decodeRegistryDocument,
  DEFAULT_BOARD_ICON,
  DEFAULT_BOARD_ID,
  encodeRegistryDocument,
  LEGACY_BOARD_NAME,
  type BoardEntry,
  type RegistryData,
} from './registryCodec';
import { allowStorageWrites, protectStorageKey, readStorageValue, removeStorageValue, writeStorageValue } from './storageAdapter';
import { seedTypes } from './typeSeed';
import { seedAssignees } from './assigneeSeed';
import { ApiError, apiGet, apiPut } from './api';
import { sessionUserName } from './sessionUser';

export const BOARD_STORAGE_KEY = 'dk_board';
export interface BoardLoadResult {
  board: BoardState;
  /** Реестр досок (v5): активная доска дублируется в `board` для удобства. */
  registry: RegistryData;
  error?: unknown;
  migrated: boolean;
}

// Кэш доски скоупится по имени сессии: у каждого пользователя свой кэш,
// чтобы вход второго пользователя в том же браузере не переписывал
// и не пересылал чужой кэш.
const boardCacheKey = (userName: string): string => `dk_board:${userName}`;

// Чистая доска стартует с базовым словарём типов (сид одноразовый:
// применяется при создании снимка, а не при каждом запуске).
const emptyBoard = (): BoardState => ({ tracks: [], tasks: [], tags: [], types: seedTypes(), assignees: seedAssignees(), selections: [] });

// Чистый реестр: одна доска «Задачи» с базовыми словарями типов и
// исполнителей и пустым списком выборок (дефолты контракта v5).
export function emptyRegistry(): RegistryData {
  return {
    version: 5,
    activeBoardId: DEFAULT_BOARD_ID,
    boards: [{
      ...createBoardEntry(DEFAULT_BOARD_ID, LEGACY_BOARD_NAME),
      icon: DEFAULT_BOARD_ICON,
      ...emptyBoard(),
    }],
  };
}

// Актуальный реестр сессии — единственная точка правды для всех записей
// (кэш и PUT всегда шлют документ целиком: replace-контракт сервера).
let currentRegistry: RegistryData = emptyRegistry();

/** Текущий реестр досок сессии (только чтение снаружи). */
export function getRegistry(): RegistryData {
  return currentRegistry;
}

export function activeBoardOf(registry: RegistryData): BoardEntry {
  return registry.boards.find((board) => board.id === registry.activeBoardId) ?? registry.boards[0];
}

const SYNC_DEBOUNCE_MS = 500;

let pendingSyncRegistry: RegistryData | null = null;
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

function pushRegistry(registry: RegistryData, keepalive = false): Promise<void> {
  // Телом PUT должен быть сам документ (а не строка) — иначе request()
  // закодирует его вторым слоем JSON.
  return apiPut('/board', encodeRegistryDocument(registry), keepalive)
    .then(() => undefined)
    .catch((error: unknown) => {
      // 401 = сессия истекла: о ней централизованно сообщает api.ts → экран
      // входа. Ошибка доски здесь только дублировала бы ситуацию тостом
      // «изменения могут не сохраниться», остающимся висеть на логине.
      if (error instanceof ApiError && error.status === 401) return;
      dispatchSyncError(error);
    });
}

function scheduleSync(registry: RegistryData): void {
  pendingSyncRegistry = registry;
  if (syncTimer !== null) clearTimeout(syncTimer);
  syncTimer = setTimeout(() => {
    syncTimer = null;
    const queued = pendingSyncRegistry;
    pendingSyncRegistry = null;
    if (queued) void pushRegistry(queued);
  }, SYNC_DEBOUNCE_MS);
}

/** Немедленная отправка отложенного снимка (импорт/восстановление). */
export async function flushBoardSync(): Promise<void> {
  if (syncTimer !== null) {
    clearTimeout(syncTimer);
    syncTimer = null;
  }
  const queued = pendingSyncRegistry;
  pendingSyncRegistry = null;
  if (queued) await pushRegistry(queued);
}

// Отложенный снимок уходит при закрытии/скрытии вкладки keepalive-запросом:
// перезагрузка страницы и мгновенное закрытие не теряют последние правки
// (500ms дебаунса — единственное окно потери).
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  const flushOnHide = () => {
    if (syncTimer === null && pendingSyncRegistry === null) return;
    const queued = pendingSyncRegistry;
    pendingSyncRegistry = null;
    if (syncTimer !== null) {
      clearTimeout(syncTimer);
      syncTimer = null;
    }
    if (queued) void pushRegistry(queued, true);
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnHide();
  });
  window.addEventListener('pagehide', flushOnHide);
}

function failed(key: string, error: unknown): BoardLoadResult {
  protectStorageKey(key, error);
  return { board: emptyBoard(), registry: emptyRegistry(), error, migrated: false };
}

// Реестр без содержимого (все доски пусты и без выборок) — «сервер без
// данных»: в этом случае наверх заливается локальный снимок. Работает и
// для v4-документа одной доски (`boards` у него нет).
const isEmptyDocument = (document: Record<string, unknown>): boolean => {
  const boards = Array.isArray(document.boards)
    ? document.boards.filter((board): board is Record<string, unknown> => typeof board === 'object' && board !== null)
    : [document];
  return boards.every((board) => ['tracks', 'tasks', 'tags', 'types', 'assignees', 'selections'].every((key) => {
    const value = board[key];
    return !Array.isArray(value) || value.length === 0;
  }));
};

/** Строка кэша → реестр: v5-документ или легаси v1–v4-снимок (миграция). */
function parseRegistryDocument(raw: string): RegistryData | null {
  try {
    const decoded = decodeRegistryDocument(JSON.parse(raw));
    return decoded.ok && decoded.registry ? decoded.registry : null;
  } catch {
    return null;
  }
}

/** Одиночная доска v1–v4 → реестр с одной доской (легаси-константы). */
function boardToRegistry(board: BoardState): RegistryData {
  return {
    version: 5,
    activeBoardId: DEFAULT_BOARD_ID,
    boards: [{ ...createBoardEntry(DEFAULT_BOARD_ID, LEGACY_BOARD_NAME), icon: DEFAULT_BOARD_ICON, ...board }],
  };
}

/**
 * Первый вход: на пустом сервере локальный снимок заливается наверх.
 * Кэш скоупится по имени; нескоупленный legacy — снимок `dk_board`
 * (v1–v5) или пара `dk_tracks`+`tasks` (формат до появления снимка) —
 * читается один раз и удаляется: его подхватывает первый вошедший
 * пользователь.
 */
function pickLocalRegistry(userName: string | null): { registry: RegistryData; fromScoped: boolean } | null {
  const scopedKey = userName ? boardCacheKey(userName) : null;
  if (scopedKey) {
    const scoped = readStorageValue(scopedKey);
    if (scoped.ok && scoped.value !== null) {
      const registry = parseRegistryDocument(scoped.value);
      if (registry) return { registry, fromScoped: true };
    }
  }
  const legacy = readStorageValue(BOARD_STORAGE_KEY);
  if (legacy.ok && legacy.value !== null) {
    const registry = parseRegistryDocument(legacy.value);
    if (registry) {
      removeStorageValue(BOARD_STORAGE_KEY);
      return { registry, fromScoped: false };
    }
  }
  const legacyBoard = readLegacyBoardPair();
  if (legacyBoard !== null) {
    removeStorageValue('dk_tracks');
    removeStorageValue('tasks');
    return { registry: boardToRegistry(legacyBoard), fromScoped: false };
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
    return decoded.ok ? { ...decoded.board, selections: decoded.board.selections ?? [] } : null;
  } catch {
    return null;
  }
}

function writeRegistryCache(key: string | null, registry: RegistryData): { ok: true } | { ok: false; error: unknown } {
  if (!key) return { ok: true };
  return writeStorageValue(key, JSON.stringify(encodeRegistryDocument(registry)));
}

function toResult(registry: RegistryData, error: unknown, migrated: boolean): BoardLoadResult {
  currentRegistry = registry;
  // Активная доска передаётся старым контрактом (BoardState) — вся прежняя
  // доменная механика работает с её содержимым.
  return { board: activeBoardOf(registry), registry, error, migrated };
}

/**
 * Загрузка доски — единственный promise на сессию: StrictMode и повторные
 * монтирования не должны гонкой двух claim затирать подхваченный legacy
 * пустым сервером. Сброс — при выходе из сессии (resetBoardLoad).
 */
let loadState: { user: string | null; promise: Promise<BoardLoadResult> } | null = null;

export function resetBoardLoad(): void {
  loadState = null;
  currentRegistry = emptyRegistry();
}

export function loadBoard(): Promise<BoardLoadResult> {
  const user = sessionUserName();
  if (loadState && loadState.user === user) return loadState.promise;
  loadState = { user, promise: performLoad(user) };
  return loadState.promise;
}

/** Загрузка реестра досок: сервер авторитетен; пустой сервер ← локальный снимок; недоступный сервер → кэш. */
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
    const read = scopedKey ? readStorageValue(scopedKey) : null;
    const cached = read?.ok && read.value !== null ? parseRegistryDocument(read.value) : null;
    if (cached) return toResult(cached, networkError, false);
    const legacy = readStorageValue(BOARD_STORAGE_KEY);
    if (legacy.ok && legacy.value !== null) {
      const parsed = parseRegistryDocument(legacy.value);
      if (parsed) return toResult(parsed, networkError, false);
    }
    const legacyBoard = readLegacyBoardPair();
    if (legacyBoard !== null) return toResult(boardToRegistry(legacyBoard), networkError, false);
    return failed(scopedKey ?? BOARD_STORAGE_KEY, networkError);
  }

  const decoded = decodeRegistryDocument(serverDocument);
  if (!decoded.ok || !decoded.registry) return failed(scopedKey ?? BOARD_STORAGE_KEY, decoded.issues);

  // Сервер без досок и без локального снимка → дефолтная доска «Задачи» с
  // базовыми словарями (прежнее поведение emptyBoard() в контракте v4).
  const seeded = decoded.registry.boards.length ? decoded.registry : emptyRegistry();

  if (isEmptyDocument(serverDocument)) {
    const local = pickLocalRegistry(userName);
    if (local) {
      await pushRegistry(local.registry);
      const saved = writeRegistryCache(scopedKey, local.registry);
      if (!saved.ok) return toResult(local.registry, saved.error, !local.fromScoped);
      return toResult(local.registry, undefined, !local.fromScoped);
    }
  }

  // Сервер выигрывает: кэш перезаписывается серверным снимком.
  const saved = writeRegistryCache(scopedKey, seeded);
  if (!saved.ok) return toResult(seeded, saved.error, false);
  return toResult(seeded, undefined, false);
}

/** Сохранение правок содержимого активной доски (кэш + отложенная синхронизация). */
export function saveBoard(board: BoardState, recover = false) {
  const userName = sessionUserName();
  let saved: { ok: true } | { ok: false; error: unknown } = { ok: true };
  currentRegistry = {
    ...currentRegistry,
    boards: currentRegistry.boards.map((entry) =>
      entry.id === activeBoardOf(currentRegistry).id ? { ...entry, ...board } : entry),
  };
  if (userName) {
    const cacheKey = boardCacheKey(userName);
    // Явное восстановление (импорт) снимает защиту битого ключа.
    if (recover) allowStorageWrites(cacheKey);
    saved = writeRegistryCache(cacheKey, currentRegistry);
  }
  if (saved.ok) {
    scheduleSync(currentRegistry);
    if (recover) void flushBoardSync();
  }
  return saved;
}

/**
 * Правка реестра досок/выборок: применяется к текущему снимку, сразу
 * пишется в кэш и уходит на сервер штатным отложенным снимком.
 */
export function mutateRegistry(update: (registry: RegistryData) => RegistryData): RegistryData {
  currentRegistry = update(currentRegistry);
  const userName = sessionUserName();
  if (userName) writeRegistryCache(boardCacheKey(userName), currentRegistry);
  scheduleSync(currentRegistry);
  return currentRegistry;
}
