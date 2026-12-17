import type { BoardState } from '../domain/board/types';
import { decodeBoardDocument } from './boardCodec';
import { isValidKey } from './deepLink';
import { isPlainTask } from './taskCodec';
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
import { applyPatch, diffRegistry, patchIsEmpty, type SyncOp } from './syncOps';
import {
  adoptSyncRevision,
  discardLocalOps,
  flushSyncOpsKeepalive,
  noteLocalPatch,
  onRemoteDocument,
  onRemoteOps,
  onSyncAccepted,
  setLegacySnapshotFlush,
  startSyncTransport,
  stopSyncTransport,
} from './syncTransport';

export const BOARD_STORAGE_KEY = 'dk_board';
export interface BoardLoadResult {
  board: BoardState;
  /** Реестр досок (v5): активная доска дублируется в `board` для удобства. */
  registry: RegistryData;
  error?: unknown;
  migrated: boolean;
  /**
   * Сервер подтвердил текущий документ (GET с содержимым или успешный PUT).
   * Пока false (сервер недоступен или реестр — локальная заглушка пустого
   * аккаунта) deep links не решают «не найдено» — иначе ложный тост появится
   * и на медленной сети, и на первом входе нового пользователя, чьи ключи
   * сервер ещё не выдал. Состояние живёт в isDocumentConfirmed() — оно
   * обновляется и после загрузки (эхо PUT).
   */
  serverSynced: boolean;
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

const registryPatchedListeners = new Set<(registry: RegistryData) => void>();

/** Подписка на применение ключей deep links из ответа PUT (реестр изменился). */
export function onRegistryPatched(listener: (registry: RegistryData) => void): () => void {
  registryPatchedListeners.add(listener);
  return () => {
    registryPatchedListeners.delete(listener);
  };
}

// Ключи deep links (code/number досок, key задач) собираются отдельно от
// реестра: реестр пересобирается при каждом сохранении содержимого, а ключи
// принадлежат id и не должны теряться между копиями. Хранилище только
// пополняется: удалённые сущности в упоре не участвуют (их id не выдаются).
interface DocumentKeys {
  boards: Map<string, { code?: string; number?: number; key?: string }>;
  tasks: Map<string, string>;
}

let documentKeys: DocumentKeys = { boards: new Map(), tasks: new Map() };
const documentKeyListeners = new Set<() => void>();

/** Текущие ключи deep links (только чтение снаружи). */
export function getDocumentKeys(): DocumentKeys {
  return documentKeys;
}

/** Подписка на новые ключи deep links (ответы PUT, загрузка документа). */
export function onDocumentKeys(listener: () => void): () => void {
  documentKeyListeners.add(listener);
  return () => {
    documentKeyListeners.delete(listener);
  };
}

// Сервер подтвердил текущий документ (ответ GET с содержимым или успешный
// PUT): доски и их ключи существуют на сервере. Локальная заглушка пустого
// аккаунта и офлайн-кэш подтверждения не имеют — их ключи могут появиться
// в ближайшем ответе (новый аккаунт получает ключ доски первым же
// сохранением), поэтому deep links не решают «не найдено» по незнакомым
// ключам, пока подтверждения нет (AC-006).
let documentConfirmed = false;
const documentConfirmedListeners = new Set<() => void>();

/** Документ подтверждён сервером (только чтение снаружи). */
export function isDocumentConfirmed(): boolean {
  return documentConfirmed;
}

/** Подписка на смену подтверждённости документа. */
export function onDocumentConfirmed(listener: () => void): () => void {
  documentConfirmedListeners.add(listener);
  return () => {
    documentConfirmedListeners.delete(listener);
  };
}

function setDocumentConfirmed(confirmed: boolean): void {
  if (documentConfirmed === confirmed) return;
  documentConfirmed = confirmed;
  documentConfirmedListeners.forEach((listener) => listener());
}

/** Добавить ключи к известным: прежние значения не удаляются. */
function rememberDocumentKeys(
  boards: Iterable<readonly [string, { code?: string; number?: number; key?: string }]>,
  tasks: Iterable<readonly [string, string]>,
): void {
  let changed = false;
  for (const [id, keys] of boards) {
    const known = documentKeys.boards.get(id) ?? {};
    const code = known.code ?? keys.code;
    const number = known.number ?? keys.number;
    const key = known.key ?? keys.key;
    const merged = {
      ...(code ? { code } : {}),
      ...(number ? { number } : {}),
      ...(key ? { key } : {}),
    };
    if (merged.code !== known.code || merged.number !== known.number || merged.key !== known.key) {
      documentKeys.boards.set(id, merged);
      changed = true;
    }
  }
  for (const [id, key] of tasks) {
    if (documentKeys.tasks.get(id) !== key) {
      documentKeys.tasks.set(id, key);
      changed = true;
    }
  }
  if (changed) documentKeyListeners.forEach((listener) => listener());
}

/**
 * Ключи deep links из ответа PUT применяются по id и ТОЛЬКО с ключами:
 * поздний ответ не затирает локальные правки, сделанные после запроса, а
 * повторное применение того же документа ничего не меняет (AC-001). Ключи —
 * собственность сервера: их появление не создаёт undo-точек и не трогает
 * историю доски.
 */
export function applyDocumentKeys(document: unknown): RegistryData {
  const current = currentRegistry;
  if (!isPlainTask(document) || !Array.isArray(document.boards)) return current;

  const boardKeys = new Map<string, { code?: string; number?: number; key?: string }>();
  const taskKeys = new Map<string, string>();
  for (const raw of document.boards as unknown[]) {
    if (!isPlainTask(raw) || typeof raw.id !== 'string') continue;
    boardKeys.set(raw.id, {
      ...(typeof raw.code === 'string' && raw.code ? { code: raw.code } : {}),
      ...(typeof raw.number === 'number' && Number.isInteger(raw.number) ? { number: raw.number } : {}),
      ...(typeof raw.key === 'string' && raw.key && isValidKey(raw.key) ? { key: raw.key } : {}),
    });
    if (!Array.isArray(raw.tasks)) continue;
    for (const rawTask of raw.tasks as unknown[]) {
      if (!isPlainTask(rawTask) || typeof rawTask.id !== 'string') continue;
      if (typeof rawTask.key === 'string' && rawTask.key && isValidKey(rawTask.key)) {
        taskKeys.set(rawTask.id, rawTask.key);
      }
    }
  }
  rememberDocumentKeys(boardKeys, taskKeys);

  let changed = false;
  const boards = current.boards.map((board) => {
    const keys = boardKeys.get(board.id);
    const tasks = board.tasks.map((task) => {
      const key = taskKeys.get(task.id);
      if (!key || task.key === key) return task;
      changed = true;
      return { ...task, key };
    });
    if (!keys) return { ...board, tasks };
    const code = keys.code ?? board.code;
    const number = keys.number ?? board.number;
    const key = keys.key ?? board.key;
    if (code === board.code && number === board.number && key === board.key) return { ...board, tasks };
    changed = true;
    return {
      ...board,
      tasks,
      ...(code ? { code } : {}),
      ...(number ? { number } : {}),
      ...(key ? { key } : {}),
    };
  });

  if (!changed) return current;

  const patched: RegistryData = { ...current, boards };
  currentRegistry = patched;
  const userName = sessionUserName();
  if (userName) writeRegistryCache(boardCacheKey(userName), patched);
  registryPatchedListeners.forEach((listener) => listener(patched));
  return patched;
}

function pushRegistry(registry: RegistryData, keepalive = false): Promise<boolean> {
  // Телом PUT должен быть сам документ (а не строка) — иначе request()
  // закодирует его вторым слоем JSON.
  return apiPut('/board', encodeRegistryDocument(registry), keepalive)
    .then((document: unknown) => {
      // PUT отвечает 200 с актуальным документом: сервер назначает ключи
      // deep links только что созданным строкам, и клиент обязан их принять.
      applyDocumentKeys(document);
      if (isPlainTask(document) && typeof document.rev === 'number') adoptSyncRevision(document.rev);
      // Документ подтверждён: все строки известны серверу и имеют ключи —
      // «не найдено» получает право прозвучать (AC-006).
      setDocumentConfirmed(true);
      return true;
    })
    .catch((error: unknown) => {
      // 401 = сессия истекла: о ней централизованно сообщает api.ts → экран
      // входа. Ошибка доски здесь только дублировала бы ситуацию тостом
      // «изменения могут не сохраниться», остающимся висеть на логине.
      if (error instanceof ApiError && error.status === 401) return false;
      dispatchSyncError(error);
      return false;
    });
}

// Живая синхронизация: каждое локальное изменение реестра — операция
// doc.patch (полевой дифф), которая транслируется соседним вкладкам и уезжает
// на сервер операционным API (utils/syncTransport). Replace-контракт
// (полный PUT) остаётся для импорта/восстановления и для сервера без
// /api/board/ops — такой сервер уводит транспорт в legacy-режим.
function commitLocalRegistry(next: RegistryData): void {
  const prev = currentRegistry;
  currentRegistry = next;
  const patch = diffRegistry(prev, next);
  if (!patchIsEmpty(patch)) noteLocalPatch(patch);
}

const remoteRegistryListeners = new Set<(registry: RegistryData) => void>();

/**
 * Подписка на применение чужих операций (вкладка/другое устройство): реестр
 * изменился синхронно — носитель состояния (useBoard) дотягивает свои
 * истории досок. Ключи deep links при этом приходят в составе полей опсов.
 */
export function onRemoteRegistry(listener: (registry: RegistryData) => void): () => void {
  remoteRegistryListeners.add(listener);
  return () => {
    remoteRegistryListeners.delete(listener);
  };
}

/** Чужие операции применены к документу: кэш, слушатели. */
export function applyRemoteOps(ops: SyncOp[]): void {
  if (!ops.length) return;
  let next = currentRegistry;
  for (const op of ops) next = applyPatch(next, op.patch);
  if (!next.boards.some((board) => board.id === next.activeBoardId)) {
    next = { ...next, activeBoardId: next.boards[0]?.id ?? '' };
  }
  currentRegistry = next;
  const userName = sessionUserName();
  if (userName) writeRegistryCache(boardCacheKey(userName), next);
  remoteRegistryListeners.forEach((listener) => listener(next));
}

/**
 * Полный документ из синка (журнал операций схлопнут): авторитетен
 * целиком, кроме личного состояния вида (activeBoardId — «где я смотрю»).
 */
export function applyRemoteDocument(document: unknown, pending: SyncOp[] = []): void {
  const decoded = decodeRegistryDocument(document as Record<string, unknown>);
  if (!decoded.ok || !decoded.registry) throw new Error('Invalid remote registry');
  let next = decoded.registry;
  for (const op of pending) next = applyPatch(next, op.patch);
  if (next.boards.some((board) => board.id === currentRegistry.activeBoardId)) {
    next = { ...next, activeBoardId: currentRegistry.activeBoardId };
  }
  currentRegistry = next;
  const userName = sessionUserName();
  if (userName) writeRegistryCache(boardCacheKey(userName), next);
  remoteRegistryListeners.forEach((listener) => listener(next));
}

// Живая синхронизация: слушатели операций и документов, замыкание на
// replace-контракт для legacy-серверов (полный снимок тем же дебаунсом).
onRemoteOps((ops) => applyRemoteOps(ops));
onRemoteDocument(applyRemoteDocument);
// Сервер принял пакет операций — документ подтверждён (ключи розданы эхом).
onSyncAccepted(() => setDocumentConfirmed(true));
setLegacySnapshotFlush((keepalive) => {
  void pushRegistry(currentRegistry, keepalive ?? false);
});

/**
 * Полный снимок немедленно (импорт/восстановление): replace-контракт
 * перекрывает отложенные операции — локальная очередь выбрасывается, чтобы
 * старые диффы не накатывались поверх импортированного содержимого.
 */
export async function flushBoardSync(): Promise<void> {
  discardLocalOps();
  await pushRegistry(currentRegistry);
}

// Оставшиеся правки уезжают при закрытии/скрытии вкладки: операции —
// немедленным flush'ем (keepalive-fetch), legacy-режим — снимком.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  const flushOnHide = () => {
    void flushSyncOpsKeepalive();
  };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') flushOnHide();
  });
  window.addEventListener('pagehide', flushOnHide);
}

function failed(key: string, error: unknown): BoardLoadResult {
  protectStorageKey(key, error);
  return { board: emptyBoard(), registry: emptyRegistry(), error, migrated: false, serverSynced: false };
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

function toResult(registry: RegistryData, error: unknown, migrated: boolean, serverSynced: boolean): BoardLoadResult {
  currentRegistry = registry;
  // Ключи deep links запоминаются вне реестра: реестр пересобирается при
  // сохранении содержимого, а ключи живут вместе с id сущности.
  const loadedBoards: Array<readonly [string, { code?: string; number?: number; key?: string }]> = [];
  const loadedTasks: Array<readonly [string, string]> = [];
  for (const entry of registry.boards) {
    loadedBoards.push([entry.id, {
      ...(entry.code ? { code: entry.code } : {}),
      ...(entry.number ? { number: entry.number } : {}),
      ...(entry.key ? { key: entry.key } : {}),
    }]);
    for (const task of entry.tasks) {
      if (task.key) loadedTasks.push([task.id, task.key]);
    }
  }
  rememberDocumentKeys(loadedBoards, loadedTasks);
  // Активная доска передаётся старым контрактом (BoardState) — вся прежняя
  // доменная механика работает с её содержимым.
  return { board: activeBoardOf(registry), registry, error, migrated, serverSynced };
}

/**
 * Загрузка доски — единственный promise на сессию: StrictMode и повторные
 * монтирования не должны гонкой двух claim затирать подхваченный legacy
 * пустым сервером. Сброс — при выходе из сессии (resetBoardLoad).
 */
let loadState: { user: string | null; promise: Promise<BoardLoadResult> } | null = null;

export function resetBoardLoad(): void {
  stopSyncTransport();
  loadState = null;
  currentRegistry = emptyRegistry();
  documentKeys = { boards: new Map(), tasks: new Map() };
  setDocumentConfirmed(false);
}

export function loadBoard(): Promise<BoardLoadResult> {
  const user = sessionUserName();
  if (loadState && loadState.user === user) return loadState.promise;
  loadState = {
    user,
    // Живая синхронизация стартует после загрузки документа: поллер и
    // канал вкладок работают на обогащение (utils/syncTransport).
    promise: performLoad(user).then((result) => {
      startSyncTransport();
      return result;
    }),
  };
  return loadState.promise;
}

/** Загрузка реестра досок: сервер авторитетен; пустой сервер ← локальный снимок; недоступный сервер → кэш. */
async function performLoad(user: string | null): Promise<BoardLoadResult> {
  const userName = user;
  const scopedKey = userName ? boardCacheKey(userName) : null;
  // Каждая загрузка решает подтверждённость заново: прежний ответ сервера
  // ничего не говорит о документе следующей сессии или другого пользователя.
  setDocumentConfirmed(false);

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
    if (cached) return toResult(cached, networkError, false, false);
    const legacy = readStorageValue(BOARD_STORAGE_KEY);
    if (legacy.ok && legacy.value !== null) {
      const parsed = parseRegistryDocument(legacy.value);
      if (parsed) return toResult(parsed, networkError, false, false);
    }
    const legacyBoard = readLegacyBoardPair();
    if (legacyBoard !== null) return toResult(boardToRegistry(legacyBoard), networkError, false, false);
    return failed(scopedKey ?? BOARD_STORAGE_KEY, networkError);
  }

  const decoded = decodeRegistryDocument(serverDocument);
  if (!decoded.ok || !decoded.registry) return failed(scopedKey ?? BOARD_STORAGE_KEY, decoded.issues);
  // Ревизия документа — отправная точка дельт синка (поллер спрашивает «с неё»).
  if (typeof serverDocument.rev === 'number') adoptSyncRevision(serverDocument.rev);

  // Сервер прислал содержимое (бэкфилл ключей выполняется до ответа, у строк
  // уже есть коды/ключи) — такой документ подтверждён.
  if (decoded.registry.boards.length) setDocumentConfirmed(true);

  // Сервер без досок и без локального снимка → дефолтная доска «Задачи» с
  // базовыми словарями (прежнее поведение emptyBoard() в контракте v4).
  const seeded = decoded.registry.boards.length ? decoded.registry : emptyRegistry();

  if (isEmptyDocument(serverDocument)) {
    const local = pickLocalRegistry(userName);
    if (local) {
      // Снимок становится текущим ДО PUT: ответ сервера назначает ключи
      // deep links, и применять их надо именно к этому реестру (а не к пустой
      // заглушке, которая была текущей в момент запроса).
      currentRegistry = local.registry;
      await pushRegistry(local.registry);
      const patched = getRegistry();
      const saved = writeRegistryCache(scopedKey, patched);
      if (!saved.ok) return toResult(patched, saved.error, !local.fromScoped, isDocumentConfirmed());
      return toResult(patched, undefined, !local.fromScoped, isDocumentConfirmed());
    }
  }

  // Сервер выигрывает: кэш перезаписывается серверным снимком. У локальной
  // заглушки пустого аккаунта подтверждения нет: сервер её ещё не видел и
  // ключи доске не выдавал — тосты «не найдено» молчат до первого PUT (AC-006).
  const saved = writeRegistryCache(scopedKey, seeded);
  if (!saved.ok) return toResult(seeded, saved.error, false, isDocumentConfirmed());
  return toResult(seeded, undefined, false, isDocumentConfirmed());
}

/** Сохранение правок содержимого активной доски (кэш + отложенная синхронизация). */
export function saveBoard(board: BoardState, recover = false) {
  const userName = sessionUserName();
  let saved: { ok: true } | { ok: false; error: unknown } = { ok: true };
  commitLocalRegistry({
    ...currentRegistry,
    boards: currentRegistry.boards.map((entry) =>
      entry.id === activeBoardOf(currentRegistry).id ? { ...entry, ...board } : entry),
  });
  if (userName) {
    const cacheKey = boardCacheKey(userName);
    // Явное восстановление (импорт) снимает защиту битого ключа.
    if (recover) allowStorageWrites(cacheKey);
    saved = writeRegistryCache(cacheKey, currentRegistry);
  }
  if (saved.ok && recover) void flushBoardSync();
  return saved;
}

/**
 * Правка реестра досок/выборок: применяется к текущему снимку, сразу
 * пишется в кэш и уходит на сервер операцией синхронизации (doc.patch).
 */
export function mutateRegistry(update: (registry: RegistryData) => RegistryData): RegistryData {
  commitLocalRegistry(update(currentRegistry));
  const userName = sessionUserName();
  if (userName) writeRegistryCache(boardCacheKey(userName), currentRegistry);
  return currentRegistry;
}
