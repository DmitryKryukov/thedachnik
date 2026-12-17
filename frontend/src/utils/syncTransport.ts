// Транспорт live-синхронизации документа (две вкладки/устройства одного
// аккаунта). Протокол — полевые операции doc.patch (utils/syncOps):
// короткие HTTP-запросы к Laravel (record коротких CGI-процессов shared
// хостинга, без WebSocket): POST /api/board/ops и GET /api/board/ops?since=N.
// Вкладки одного браузера обмениваются операциями через BroadcastChannel —
// обновление почти мгновенное, поллер догоняет сервер.
//
// Политики (константы — менять сюда): активная вкладка — раз в
// SYNC_POLL_ACTIVE_MS, свёрнутая — пауза с немедленным досинком по фокусу;
// офлайн-правки тихо копятся в outbox и уезжают перезапущенным flush'ем;
// журнал короче SYNC_RETENTION_ROWS схлопывается — поллер просит полный
// документ.
import { ApiError, apiGet, apiPost } from './api';
import {
  SYNC_OP_VERSION,
  patchIsEmpty,
  touchesOf,
  touchKey,
  type SyncOp,
  type SyncPatch,
  type SyncTouch,
} from './syncOps';
import { sessionUserName } from './sessionUser';

export const SYNC_POLL_ACTIVE_MS = 2000;
export const SYNC_POLL_BACKGROUND_MS = 30000;
export const SYNC_FLUSH_DEBOUNCE_MS = 400;
export const SYNC_RETENTION_ROWS = 500;

const OUTBOX_KEY = (user: string) => `dk_sync_outbox:${user}`;


type RemoteListener = (ops: SyncOp[], source: 'poll' | 'channel' | 'echo') => void;

const remoteListeners = new Set<RemoteListener>();
let revision = 0;
let outbox: SyncOp[] = [];
let generation = 0;
let fullRevision = 0;
// Чужие правки сущностей/списков по ревизиям: undo молча не откатывает их.
const remoteTouchAt = new Map<string, number>();
// Полный снимок вместо операций: сервер не знает /api/board/ops (старый
// бэкенд) — работаем прежним replace-контрактом, синхронизация отложена.
let legacyMode = false;
let legacyFlush: ((keepalive?: boolean) => void | Promise<void>) | null = null;
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let flushInFlight = false;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let started = false;
let channel: BroadcastChannel | null = null;

export function getSyncRevision(): number {
  return revision;
}

export function adoptSyncRevision(next: number): void {
  if (Number.isFinite(next) && next > revision) revision = next;
}

/** Правка чужой (не из этой вкладки) затронула сущность после `sinceRevision`. */
export function syncRemoteTouched(touch: SyncTouch, sinceRevision: number): boolean {
  const at = remoteTouchAt.get(touchKey(touch));
  return fullRevision > sinceRevision || (at !== undefined && at > sinceRevision);
}

const acceptedListeners = new Set<() => void>();

/**
 * Сервер принял пакет операций (200 POST): документ подтверждён —
 * строки известны серверу, ключи deep links розданы (AC-006).
 */
export function onSyncAccepted(listener: () => void): () => void {
  acceptedListeners.add(listener);
  return () => {
    acceptedListeners.delete(listener);
  };
}

export function onRemoteOps(listener: RemoteListener): () => void {
  remoteListeners.add(listener);
  return () => {
    remoteListeners.delete(listener);
  };
}

// BroadcastChannel даёт предварительный результат. Курсор меняется только
// после применения непрерывной серверной истории вместе с выданными ключами.
function notifyRemote(ops: SyncOp[], source: 'poll' | 'channel' | 'echo', next: number, pending: SyncOp[]): void {
  if (!ops.length) return;
  const own = new Set(outbox.map((op) => op.id));
  const touches = ops.filter((op) => !own.has(op.id)).flatMap((op) => touchesOf(op.patch));
  remoteListeners.forEach((listener) => listener([...ops, ...pending], source));
  for (const touch of touches) remoteTouchAt.set(touchKey(touch), next);
}

const hasDom = (): boolean => typeof document !== 'undefined' && typeof window !== 'undefined';

function readOutbox(): SyncOp[] {
  const user = sessionUserName();
  if (!user || typeof localStorage === 'undefined') return [];
  try {
    const raw = localStorage.getItem(OUTBOX_KEY(user));
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed as SyncOp[] : [];
  } catch {
    return [];
  }
}

function writeOutbox(): void {
  const user = sessionUserName();
  if (!user || typeof localStorage === 'undefined') return;
  try {
    if (outbox.length) localStorage.setItem(OUTBOX_KEY(user), JSON.stringify(outbox));
    else localStorage.removeItem(OUTBOX_KEY(user));
  } catch {
    // хранилище недоступно — операции остаются в памяти до следующего flush
  }
}

/** setTimeout с unref в Node: фоновые таймеры не держат процесс юнит-тестов. */
function later(callback: () => void, delay: number): ReturnType<typeof setTimeout> {
  const timer = setTimeout(callback, delay);
  if (typeof timer === 'object' && timer !== null && 'unref' in timer) timer.unref();
  return timer;
}

function scheduleFlush(): void {
  if (flushTimer !== null) clearTimeout(flushTimer);
  flushTimer = later(() => {
    flushTimer = null;
    void flushSyncOps();
  }, SYNC_FLUSH_DEBOUNCE_MS);
}

function loadChannel(): void {
  // Канал — только для вкладок браузера: в Node (юнит-тесты) BroadcastChannel
  // существует, но держит event loop живым после завершения тестов.
  if (channel || !hasDom() || typeof BroadcastChannel === 'undefined') return;
  channel = new BroadcastChannel('dk-board-sync:' + sessionUserName());
  channel.onmessage = (event: MessageEvent) => {
    const data = event.data as { type?: string; ops?: SyncOp[]; revision?: number } | null;
    if (!data || data.type !== 'ops' || !Array.isArray(data.ops)) return;
    notifyRemote(data.ops, 'channel', revision + 1, outbox);
  };
}

/**
 * Локальная правка: операция попадает в очередь, транслируется соседним
 * вкладкам и едет на сервер коротким POST (дебаунс — один запрос на серию
 * действий). В legacy-режиме вместо операций уезжает полный снимок.
 */
export function noteLocalPatch(patch: SyncPatch): void {
  if (patchIsEmpty(patch)) return;
  const op: SyncOp = { v: SYNC_OP_VERSION, type: 'doc.patch', id: crypto.randomUUID(), patch };
  outbox.push(op);
  writeOutbox();
  loadChannel();
  channel?.postMessage({ type: 'ops', ops: [op], revision });
  scheduleFlush();
}

/** Немедленная отправка очереди (импорт/восстановление/скрытие вкладки). */
export async function flushSyncOps(keepalive = false): Promise<void> {
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (flushInFlight) return;
  if (legacyMode) {
    // replace-контракт: очередь операций можно выбросить — снимок целиком
    // перекрывает её содержимое.
    outbox = [];
    writeOutbox();
    await legacyFlush?.(keepalive);
    return;
  }
  if (!outbox.length) return;
  flushInFlight = true;
  const batch = outbox.slice(0, SYNC_RETENTION_ROWS);
  const since = revision;
  const session = generation;
  try {
    const response = await apiPost('/board/ops', { since, ops: batch }, keepalive) as OpsResponse;
    if (session !== generation) return;
    await receive(response, since, batch, session);
    if (session !== generation) return;
    outbox = outbox.slice(batch.length);
    writeOutbox();
    acceptedListeners.forEach((listener) => listener());
    if (outbox.length) scheduleFlush();
  } catch (error) {
    if (session !== generation) return;
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      // Сервер без операционного API: уходим на replace-контракт — иначе
      // правки не доедут вообще.
      legacyMode = true;
      writeOutbox();
      await legacyFlush?.();
      return;
    }
    // Прочие ошибки (сеть, 5xx): очередь остаётся, повторит следующий flush.
  } finally {
    if (session === generation) flushInFlight = false;
  }
}

interface OpsResponse {
  revision?: unknown;
  ops?: unknown[];
  full?: unknown;
  document?: unknown;
}

type DocumentListener = (document: unknown, pending: SyncOp[]) => void;
const documentListeners = new Set<DocumentListener>();

/** Полный документ (журнал схлопнут или первый синк): принимающий решает, как принять. */
export function onRemoteDocument(listener: DocumentListener): () => void {
  documentListeners.add(listener);
  return () => {
    documentListeners.delete(listener);
  };
}

async function receive(response: OpsResponse, since: number, batch: SyncOp[], session: number): Promise<void> {
  const pending = () => outbox.slice(batch.length);
  const snapshot = (document: unknown, next: number) => {
    if (!Number.isSafeInteger(next) || next < revision) throw new Error('Invalid snapshot revision');
    documentListeners.forEach((listener) => listener(document, pending()));
    fullRevision = revision = next;
  };
  try {
    const next = response.revision;
    if (typeof next !== 'number' || !Number.isSafeInteger(next) || next < 0) throw new Error('Invalid revision');
    if (next < revision) return; // параллельный запрос уже применил более свежую историю
    if (response.full) {
      snapshot(response.document, next);
      return;
    }
    if (!Array.isArray(response.ops) || response.ops.length !== next - since) throw new Error('Missing operations');
    const ops = response.ops.slice(revision - since) as SyncOp[];
    const seen = new Set(ops.map((op) => op.id));
    notifyRemote(ops, batch.length ? 'echo' : 'poll', next, pending().filter((op) => !seen.has(op.id)));
    revision = next;
  } catch {
    // Повторное чтение вместо пропуска неразобранного патча. При сбое
    // сохраняем и старый курсор, и очередь, включая отправленный пакет.
    const doc = await apiGet('/board') as { rev: number };
    if (session === generation) snapshot(doc, doc.rev);
  }
}

async function pollOnce(): Promise<void> {
  const session = generation;
  const since = revision;
  try {
    const response = await apiGet('/board/ops?since=' + since) as OpsResponse;
    if (session === generation) await receive(response, since, [], session);
  } catch (error) {
    if (session === generation && error instanceof ApiError && (error.status === 404 || error.status === 405)) legacyMode = true;
  }
  if (session === generation && outbox.length && !flushTimer && !flushInFlight) scheduleFlush();
}

function schedulePoll(delay: number): void {
  if (pollTimer !== null) clearTimeout(pollTimer);
  pollTimer = later(async () => {
    pollTimer = null;
    await pollOnce();
    if (started) schedulePoll(hasDom() && document.visibilityState === 'hidden' ? SYNC_POLL_BACKGROUND_MS : SYNC_POLL_ACTIVE_MS);
  }, delay);
}

const onVisible = () => {
  if (!started || !hasDom()) return;
  if (document.visibilityState === 'visible') {
    void pollOnce();
    schedulePoll(SYNC_POLL_ACTIVE_MS);
  } else {
    schedulePoll(SYNC_POLL_BACKGROUND_MS);
  }
};

/**
 * Старт транспорта сессии: поллер + канал. Идемпотентно; стартовать нужно
 * после загрузки документа (усыновление его ревизии — adoptSyncRevision).
 */
export function startSyncTransport(): void {
  if (!hasDom()) return; // юнит-тесты без DOM: живой синк стартует только в браузере
  if (started) return;
  outbox = readOutbox();
  started = true;
  loadChannel();
  if (hasDom()) {
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
  }
  schedulePoll(0);
  if (outbox.length) scheduleFlush();
}

export function stopSyncTransport(): void {
  started = false;
  if (pollTimer !== null) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
  if (flushTimer !== null) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (hasDom()) {
    document.removeEventListener('visibilitychange', onVisible);
    window.removeEventListener('focus', onVisible);
  }
  channel?.close();
  channel = null;
  outbox = [];
  generation++;
  flushInFlight = false;
  fullRevision = 0;
  remoteTouchAt.clear();
  revision = 0;
  legacyMode = false;
}

/** replace-контракт старого сервера: коллбэк «отправь полный снимок». */
export function setLegacySnapshotFlush(flush: (keepalive?: boolean) => void | Promise<void>): void {
  legacyFlush = flush;
}

/** Выбросить локальную очередь (импорт/восстановление шлёт полный снимок). */
export function discardLocalOps(): void {
  generation++;
  flushInFlight = false;
  outbox = [];
  writeOutbox();
}

/** Для скрытия вкладки: очередь уезжает немедленно (keepalive fetch). */
export async function flushSyncOpsKeepalive(): Promise<void> {
  await flushSyncOps(true);
}
