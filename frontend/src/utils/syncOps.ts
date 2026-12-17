// Синхронизация документа между вкладками/устройствами одного аккаунта:
// полевые операции (doc.patch) поверх снимков реестра v5. Каждая правка —
// набор upserts/deletes/orders сущностей; сходимость — по полю: поле
// побеждает у последней применённой операции, независимые правки разных
// сущностей не конфликтуют, порядки списков — целыми LWW-списками.
//
// Свойство сервера (code/number/key) и личное состояние вида
// (activeBoardId — «где я смотрю») в операции не входят: ключи назначает
// сервер (эхом), вид держит устройство (dk_board_view).
import type { RegistryData, BoardEntry } from './registryCodec';
import { sameData } from '../domain/board/equality';
import type { BoardState, SelectionData } from '../domain/board/types';

export const SYNC_OP_VERSION = 1;

export type SyncEntityKind = 'board' | 'task' | 'track' | 'tag' | 'type' | 'assignee' | 'selection';

export type SyncList =
  | 'boards' | 'tracks' | 'tasks' | 'tags' | 'types' | 'assignees' | 'selections'
  | 'selectionTaskIds';

/** Скоуп сущности: '' — мета реестра (список досок), иначе id доски. */
export type SyncScope = string;

export interface SyncUpsert {
  scope: SyncScope;
  kind: SyncEntityKind;
  id: string;
  /** Только изменившиеся поля; `null` — «поле убрано». */
  fields: Record<string, unknown>;
}

export interface SyncDelete {
  scope: SyncScope;
  kind: SyncEntityKind;
  id: string;
}

export interface SyncOrder {
  scope: SyncScope;
  list: SyncList;
  /** `selectionTaskIds` — id выборки. */
  id?: string;
  ids: string[];
}

export interface SyncPatch {
  upserts: SyncUpsert[];
  deletes: SyncDelete[];
  orders: SyncOrder[];
}

export interface SyncOp {
  v: 1;
  type: 'doc.patch';
  id: string;
  patch: SyncPatch;
}

/** Затронутая правкой сущность или список — для undo «только своими». */
export interface SyncTouch {
  scope: SyncScope;
  id: string;
  entity?: SyncEntityKind;
  list?: SyncList;
}

export function patchIsEmpty(patch: SyncPatch): boolean {
  return patch.upserts.length === 0 && patch.deletes.length === 0 && patch.orders.length === 0;
}

export function touchesOf(patch: SyncPatch): SyncTouch[] {
  const touches: SyncTouch[] = [];
  for (const upsert of patch.upserts) touches.push({ scope: upsert.scope, entity: upsert.kind, id: upsert.id });
  for (const deleted of patch.deletes) touches.push({ scope: deleted.scope, entity: deleted.kind, id: deleted.id });
  for (const order of patch.orders) touches.push({ scope: order.scope, list: order.list, id: order.id ?? '' });
  return touches;
}

export function touchKey(touch: SyncTouch): string {
  return `${touch.scope}|${touch.entity ?? touch.list}|${touch.id}`;
}

// Поля-ключи глубоких ссылок: собственность сервера, в операции не пишем
// (сервер присылает их эхом; applyPatch принимает их, когда источник —
// сервер).
const SERVER_FIELDS: Partial<Record<SyncEntityKind, string[]>> = {
  board: ['code', 'number', 'key'],
  task: ['key'],
};

// Значения полей едут JSON'ом: `null` — «поле убрано», даты — ISO-строкой.
function normalizeValue(value: unknown): unknown {
  return value instanceof Date ? value.toISOString() : value;
}

function reviveValue(field: string, value: unknown): unknown {
  if (field === 'createdAt' && typeof value === 'string') return new Date(value);
  return value;
}

/** Идентичность сущности: у тега id опционален (обычный тег — по имени). */
export function entityIdOf(entity: Record<string, unknown>): string {
  return String(entity.id ?? entity.name);
}

function collectionName(kind: SyncEntityKind): SyncList {
  return kind === 'board' ? 'boards' : kind === 'selection' ? 'selections' : `${kind}s`;
}

function boardContentOf(entry: {
  tracks: unknown[]; tasks: unknown[]; tags: unknown[]; types: unknown[]; assignees: unknown[]; selections: unknown[];
}): Record<Exclude<SyncList, 'boards' | 'selectionTaskIds'>, unknown[]> {
  return {
    tracks: entry.tracks, tasks: entry.tasks, tags: entry.tags,
    types: entry.types, assignees: entry.assignees, selections: entry.selections,
  };
}

function diffList(
  scope: SyncScope,
  kind: SyncEntityKind,
  list: SyncList,
  prev: unknown[],
  next: unknown[],
  patch: SyncPatch,
): void {
  const key = (item: unknown): string => entityIdOf(item as Record<string, unknown>);
  const prevMap = new Map(prev.map((item) => [key(item), item as Record<string, unknown>]));
  const nextMap = new Map(next.map((item) => [key(item), item as Record<string, unknown>]));
  for (const [id, item] of nextMap) {
    const before = prevMap.get(id);
    const fields: Record<string, unknown> = {};
    if (!before) {
      for (const [field, value] of Object.entries(item)) {
        if (field === 'id' || value === undefined) continue;
        if (SERVER_FIELDS[kind]?.includes(field)) continue;
        fields[field] = normalizeValue(value);
      }
    } else {
      const union = new Set([...Object.keys(before), ...Object.keys(item)]);
      for (const field of union) {
        if (field === 'id' || SERVER_FIELDS[kind]?.includes(field)) continue;
        const was = before[field];
        const now = item[field];
        if (sameData(was, now)) continue;
        fields[field] = now === undefined ? null : normalizeValue(now);
      }
    }
    if (Object.keys(fields).length) patch.upserts.push({ scope, kind, id, fields });
  }
  for (const [id] of prevMap) {
    if (!nextMap.has(id)) patch.deletes.push({ scope, kind, id });
  }
  const prevIds = [...prevMap.keys()];
  const nextIds = [...nextMap.keys()];
  if (prevIds.length !== nextIds.length || prevIds.some((id, index) => id !== nextIds[index])) {
    patch.orders.push({ scope, list, ids: nextIds });
  }
}

function diffSelectionMembers(scope: SyncScope, prev: SelectionData[], next: SelectionData[], patch: SyncPatch): void {
  const before = new Map(prev.map((item) => [item.id, item.taskIds ?? []]));
  for (const item of next) {
    const ids = item.taskIds ?? [];
    const beforeIds = before.get(item.id) ?? [];
    if (beforeIds.length === ids.length && beforeIds.every((id, index) => id === ids[index])) continue;
    patch.orders.push({ scope, list: 'selectionTaskIds', id: item.id, ids: [...ids] });
  }
}

function diffContent(boardId: string, prev: BoardState, next: BoardState): SyncPatch {
  const patch: SyncPatch = { upserts: [], deletes: [], orders: [] };
  diffList(boardId, 'track', 'tracks', prev.tracks, next.tracks, patch);
  diffList(boardId, 'task', 'tasks', prev.tasks, next.tasks, patch);
  diffList(boardId, 'tag', 'tags', prev.tags, next.tags, patch);
  diffList(boardId, 'type', 'types', prev.types, next.types, patch);
  diffList(boardId, 'assignee', 'assignees', prev.assignees, next.assignees, patch);
  diffList(boardId, 'selection', 'selections', prev.selections, next.selections, patch);
  diffSelectionMembers(boardId, prev.selections, next.selections, patch);
  return patch;
}

export function diffBoardContent(boardId: string, prev: BoardState, next: BoardState): SyncPatch {
  return diffContent(boardId, prev, next);
}

function contentOf(entry: BoardEntry): BoardState {
  return {
    tracks: entry.tracks, tasks: entry.tasks, tags: entry.tags,
    types: entry.types, assignees: entry.assignees, selections: entry.selections,
  };
}

/**
 * Полный дифф реестров: мета досок (список и поля) и содержимое каждой
 * доски. Идёт через mutateRegistry/импорт; коммиты содержимого активной
 * доски используют diffBoardContent.
 */
export function diffRegistry(prev: RegistryData, next: RegistryData): SyncPatch {
  const meta: SyncPatch = { upserts: [], deletes: [], orders: [] };
  diffList('', 'board', 'boards',
    prev.boards.map((entry) => ({ id: entry.id, name: entry.name, icon: entry.icon, color: entry.color })),
    next.boards.map((entry) => ({ id: entry.id, name: entry.name, icon: entry.icon, color: entry.color })),
    meta);
  const content: SyncPatch = { upserts: [], deletes: [], orders: [] };
  const boardIds = new Set([...prev.boards, ...next.boards].map((entry) => entry.id));
  for (const boardId of boardIds) {
    const before = prev.boards.find((entry) => entry.id === boardId);
    const after = next.boards.find((entry) => entry.id === boardId);
    const beforeContent = before ? contentOf(before) : ({ tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [] });
    const afterContent = after ? contentOf(after) : ({ tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [] });
    const part = diffContent(boardId, beforeContent as BoardState, afterContent as BoardState);
    content.upserts.push(...part.upserts);
    content.deletes.push(...part.deletes);
    content.orders.push(...part.orders);
  }
  return mergePatches([meta, content]);
}

export function mergePatches(patches: SyncPatch[]): SyncPatch {
  return {
    upserts: patches.flatMap((patch) => patch.upserts),
    deletes: patches.flatMap((patch) => patch.deletes),
    orders: patches.flatMap((patch) => patch.orders),
  };
}

function applyFields(target: Record<string, unknown>, fields: Record<string, unknown>): void {
  for (const [field, raw] of Object.entries(fields)) {
    if (field === 'id') continue;
    if (raw === null) {
      delete target[field];
      continue;
    }
    target[field] = reviveValue(field, raw);
  }
}

function upsertEntity(list: unknown[], id: string, fields: Record<string, unknown>): unknown[] {
  const items = [...list];
  const index = items.findIndex((item) => entityIdOf(item as Record<string, unknown>) === id);
  const target = index >= 0
    ? { ...(items[index] as Record<string, unknown>) }
    : ({ id } as Record<string, unknown>);
  applyFields(target, fields);
  // У старых тегов и типов ключом служит имя. При переименовании
  // не добавляем прежнее имя как постоянный id только на клиенте.
  if (index >= 0) items[index] = target;
  else items.push(target);
  return items;
}

function deleteEntity(list: unknown[], id: string): unknown[] {
  return list.filter((item) => entityIdOf(item as Record<string, unknown>) !== id);
}

function reorderEntities(list: unknown[], ids: string[]): unknown[] {
  const key = (item: unknown): string => entityIdOf(item as Record<string, unknown>);
  const map = new Map(list.map((item) => [key(item), item]));
  const result: unknown[] = [];
  for (const id of ids) {
    const item = map.get(id);
    if (item) {
      result.push(item);
      map.delete(id);
    }
  }
  // Параллельно созданные сущности не теряются: дописываются в прежнем
  // относительном порядке после присланных.
  for (const item of list) if (map.has(key(item))) result.push(item);
  return result;
}

function withBoard(registry: RegistryData, boardId: string, mutate: (entry: BoardEntry) => BoardEntry): RegistryData {
  const exists = registry.boards.some((entry) => entry.id === boardId);
  const placeholder = {
    id: boardId, name: '',
    tracks: [], tasks: [], tags: [], types: [], assignees: [], selections: [],
  } as unknown as BoardEntry;
  const boards = exists
    ? registry.boards.map((entry) => (entry.id === boardId ? mutate(entry) : entry))
    : [...registry.boards, mutate(placeholder)];
  return { ...registry, boards };
}

/**
 * Применение операции к реестру. Порядок внутри patch фиксирован для обеих
 * сторон (upserts → deletes → orders); повторное применение той же операции
 * ничего не меняет (идемпотентность по построению).
 */
export function applyPatch(registry: RegistryData, patch: SyncPatch): RegistryData {
  let result = registry;
  for (const upsert of patch.upserts) {
    if (upsert.scope === '') {
      result = { ...result, boards: upsertEntity(result.boards, upsert.id, upsert.fields) as BoardEntry[] };
      continue;
    }
    result = withBoard(result, upsert.scope, (entry) => {
      const content = boardContentOf(entry);
      const list = collectionName(upsert.kind) as keyof typeof content;
      return { ...entry, [list]: upsertEntity(content[list], upsert.id, upsert.fields) } as unknown as BoardEntry;
    });
  }
  for (const deleted of patch.deletes) {
    if (deleted.scope === '') {
      result = { ...result, boards: result.boards.filter((entry) => entry.id !== deleted.id) };
      continue;
    }
    result = withBoard(result, deleted.scope, (entry) => {
      const content = boardContentOf(entry);
      const list = collectionName(deleted.kind) as keyof typeof content;
      return { ...entry, [list]: deleteEntity(content[list], deleted.id) } as unknown as BoardEntry;
    });
  }
  for (const order of patch.orders) {
    result = applyOrder(result, order);
  }
  return result;
}

function applyOrder(registry: RegistryData, order: SyncOrder): RegistryData {
  if (order.scope === '') {
    return { ...registry, boards: reorderEntities(registry.boards, order.ids) as BoardEntry[] };
  }
  return withBoard(registry, order.scope, (entry) => {
    if (order.list === 'selectionTaskIds') {
      const selections = entry.selections.map((item) => (item.id === order.id
        ? { ...item, taskIds: [...order.ids] }
        : item));
      return { ...entry, selections };
    }
    const content = boardContentOf(entry);
    const list = order.list as keyof typeof content;
    return { ...entry, [list]: reorderEntities(content[list], order.ids) } as unknown as BoardEntry;
  });
}

const SERVER_FIELD_NAMES = ['code', 'number', 'key'];

// Ключи deep links — собственность сервера и только растут: откат из
// снимка их не перетирает (снапшот мог быть сделан до их прихода).
function withServerFields(snapshotItem: unknown, current?: unknown): unknown {
  const base = snapshotItem as Record<string, unknown>;
  const cur = (current ?? {}) as Record<string, unknown>;
  const merged = { ...base };
  for (const field of SERVER_FIELD_NAMES) {
    if (cur[field] !== undefined && base[field] === undefined) merged[field] = cur[field];
  }
  return merged;
}

/**
 * Точечный откат затронутых сущностей из снимка — undo/redo «только своими»:
 * чужие правки других сущностей и чужие позиции в списках сохраняются.
 * `remoteTouched` — сущности/списки, задетые чужими операциями после:
 * их откат молча пропускается (семантика «невозможное не откатываем»).
 */
export function revertTouched(
  current: BoardState,
  snapshot: BoardState,
  touched: SyncTouch[],
  remoteTouched?: (touch: SyncTouch) => boolean,
): BoardState {
  const next = {
    tracks: [...current.tracks], tasks: [...current.tasks], tags: [...current.tags],
    types: [...current.types], assignees: [...current.assignees], selections: [...current.selections],
  } as unknown as Record<SyncList, unknown[]>;
  const before = {
    tracks: snapshot.tracks, tasks: snapshot.tasks, tags: snapshot.tags,
    types: snapshot.types, assignees: snapshot.assignees, selections: snapshot.selections,
  } as unknown as Record<SyncList, unknown[]>;
  const key = (item: unknown): string => entityIdOf(item as Record<string, unknown>);

  for (const touch of touched) {
    if (remoteTouched?.(touch)) continue;
    if (touch.entity) {
      const list = collectionName(touch.entity);
      const items = next[list];
      if (!items) continue;
      const snapshotItem = before[list].find((item) => key(item) === touch.id) ?? null;
      const index = items.findIndex((item) => key(item) === touch.id);
      if (!snapshotItem) {
        if (index >= 0) items.splice(index, 1);
        continue;
      }
      if (index >= 0) items[index] = withServerFields(snapshotItem, items[index]);
      else items.push(withServerFields(snapshotItem));
      continue;
    }
    if (touch.list === 'selectionTaskIds') {
      const selection = (before.selections as SelectionData[]).find((item) => item.id === touch.id);
      next.selections = next.selections.map((item) => (item as SelectionData).id === touch.id
        ? { ...(item as SelectionData), taskIds: [...(selection?.taskIds ?? (item as SelectionData).taskIds)] }
        : item) as unknown as unknown[];
      continue;
    }
    if (!touch.list || touch.list === 'boards') continue;
    // Порядок списка: затронутые списка ставятся по позициям снимка, чужие
    // (не бывшие в снимке) остаются в хвосте прежним относительным порядком.
    const items = next[touch.list] ?? [];
    const rank = new Map(before[touch.list].map((item, index) => [key(item), index]));
    next[touch.list] = items
      .map((item, index) => ({ item, index }))
      .sort((a, b) => (rank.get(key(a.item)) ?? Number.MAX_SAFE_INTEGER) - (rank.get(key(b.item)) ?? Number.MAX_SAFE_INTEGER)
        || a.index - b.index)
      .map(({ item }) => item);
  }
  return next as unknown as BoardState;
}
