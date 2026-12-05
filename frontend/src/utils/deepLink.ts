// Deep links досок и задач: построение и разбор сегментов
// `/{boardKey}-{boardSlug}/{taskKey}-{taskSlug}` (см. docs/ARCHITECTURE.md).
// Резолв идёт только по ключам (`DES-1`, `DES-354`); слаг — оформление
// адреса и может отсутствовать. Совпадение ключей регистронезависимо.
import { transliterate } from './translit';

/** Слаг обрезается по границе слова до этого лимита символов. */
export const SLUG_LIMIT = 60;

// Ключ вида CODE-N: 2–3 латинские буквы, опциональный числовой суффикс кода
// (DIZ2), дефис и сквозной номер. Единый валидатор для JS и PHP
// (см. tests/fixtures/translit.json и backend BoardCode).
const KEY_RE = /^([A-Z]{2,3}\d*)-(\d+)$/iu;
// Сегмент URL доски/задачи: ключ и необязательный слаг (может содержать дефисы).
const SEGMENT_RE = /^([A-Z]{2,3}\d*-\d+)(?:-(.*))?$/iu;
// Сегмент выборки — только слаг транслитом имени (без ID):
// `sprint-planirovanie`, ранее — `DES-1-…`. Пустой сегмент недопустим.
const SELECTION_SLUG_RE = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/iu;
const DASH_RUN = /-+/gu;

export function isValidKey(key: string): boolean {
  return KEY_RE.test(key);
}

/** Слаг: транслит в нижнем регистре, нелатиница → дефис, обрезка по слову. */
export function slugify(value: string, fallback: string): string {
  const latin = transliterate(value.toLowerCase());
  const cleaned = latin
    .replace(/[^a-z0-9]+/gu, '-')
    .replace(DASH_RUN, '-')
    .replace(/^-+|-+$/gu, '');
  const truncated = truncateSlug(cleaned);
  return truncated || fallback;
}

function truncateSlug(value: string): string {
  const chars = Array.from(value);
  if (chars.length <= SLUG_LIMIT) return value;
  let cut = chars.slice(0, SLUG_LIMIT).join('');
  const dash = cut.lastIndexOf('-');
  if (dash > 0) cut = cut.slice(0, dash);
  return cut.replace(/-+$/gu, '');
}

/** Сегмент адреса доски/задачи: канонический ключ верхним регистром + слаг. */
export function deepLinkSegment(key: string, title: string, fallback: string): string {
  return `${key.toUpperCase()}-${slugify(title, fallback)}`;
}

export interface DeepLinkSegment {
  /** Ключ в верхнем регистре. */
  key: string;
  /** Слаг из адреса (может быть пустым — не каноничный, но рабочий адрес). */
  slug: string;
}

/** Сегмент выборки: только слаг транслитом имени, без идентификатора. */
export interface DeepLinkSelection {
  slug: string;
}

/**
 * Разбор сегмента: `des-1-dizayn` → `{ key: 'DES-1', slug: 'dizayn' }`.
 * Мусор (не похоже на ключ) → null — вызывающая сторона трактует это как
 * «не найдено», но не как ошибку парсинга.
 */
export function parseDeepLinkSegment(segment: string): DeepLinkSegment | null {
  const match = SEGMENT_RE.exec(segment);
  if (!match) return null;
  return { key: match[1].toUpperCase(), slug: match[2] ?? '' };
}

/**
 * Сегмент выборки: `sprint-planirovanie` — только слаг транслитом имени
 * (без ID). Ключевой сегмент (`DIZ-1-…`) выборкой не является: если сегмент
 * похож на ключ, он рассматривается как задача (см. parseDeepLinkPath).
 */
export function parseSelectionSegment(segment: string): DeepLinkSelection | null {
  if (SEGMENT_RE.test(segment)) return null;
  return SELECTION_SLUG_RE.test(segment) ? { slug: segment.toLowerCase() } : null;
}

export type DeepLink =
  | { kind: 'root' }
  | { kind: 'board'; board: DeepLinkSegment }
  | { kind: 'selection'; board: DeepLinkSegment; selection: DeepLinkSelection }
  | { kind: 'task'; board: DeepLinkSegment; selection: DeepLinkSelection | null; task: DeepLinkSegment }
  | { kind: 'invalid' };

/**
 * Разбор пути (без basename — useLocation уже его отрезал):
 * «/» → root, `/DES-1-x` → доска, `/DES-1-x/sprint` → выборка доски
 * (без ID), `/DES-1-x/DES-354-y` и `/DES-1-x/sprint/DES-354-y` → задача,
 * прочее (мусор, лишние уровни) → invalid.
 */
export function parseDeepLinkPath(pathname: string): DeepLink {
  const parts = pathname.split('/').filter(Boolean);
  if (parts.length === 0) return { kind: 'root' };
  if (parts.length > 3) return { kind: 'invalid' };
  const board = parseDeepLinkSegment(parts[0]);
  if (!board) return { kind: 'invalid' };
  if (parts.length === 1) return { kind: 'board', board };
  const second = parseDeepLinkSegment(parts[1]);
  if (parts.length === 2) {
    if (second) return { kind: 'task', board, selection: null, task: second };
    const selection = parseSelectionSegment(parts[1]);
    return selection ? { kind: 'selection', board, selection } : { kind: 'invalid' };
  }
  // Три сегмента: доска / выборка (слаг без ID) / задача.
  const selection = parseSelectionSegment(parts[1]);
  const task = parseDeepLinkSegment(parts[2]);
  if (!selection || !task) return { kind: 'invalid' };
  return { kind: 'task', board, selection, task };
}

/** Сегмент и путь доски по её ключу и имени (путь null без ключа). */
export function boardSegmentOf(board: { key?: string; name: string }): string | null {
  return board.key ? deepLinkSegment(board.key, board.name, 'board') : null;
}

export function boardPathOf(board: { key?: string; name: string }): string | null {
  const segment = boardSegmentOf(board);
  return segment ? `/${segment}` : null;
}

/** Сегмент выборки: только слаг транслитом имени (без ID). */
export function selectionSegmentOf(selection: { name: string }): string {
  return slugify(selection.name, 'selection');
}

export function selectionPathOf(
  board: { key?: string; name: string },
  selection: { name: string },
): string | null {
  const boardSegment = boardSegmentOf(board);
  return boardSegment ? `/${boardSegment}/${selectionSegmentOf(selection)}` : null;
}

/** Сегмент и путь задачи (путь null без ключа у доски или задачи). */
export function taskSegmentOf(task: { key?: string; title: string }): string | null {
  return task.key ? deepLinkSegment(task.key, task.title, 'task') : null;
}

export function taskPathOf(
  board: { key?: string; name: string },
  task: { key?: string; title: string },
  selection?: { name: string } | null,
): string | null {
  const boardSegment = boardSegmentOf(board);
  const taskSegment = taskSegmentOf(task);
  if (!boardSegment || !taskSegment) return null;
  const base = selection ? `/${boardSegment}/${selectionSegmentOf(selection)}` : `/${boardSegment}`;
  return `${base}/${taskSegment}`;
}

/** Каноничность адреса: слаги и регистр совпадают с построенным путём. */
export function canonicalPath(pathname: string, path: string | null): boolean {
  if (path === null) return true;
  return normalizePath(pathname) === normalizePath(path);
}

function normalizePath(pathname: string): string {
  return pathname.replace(/\/+$/gu, '') || '/';
}

/**
 * База роутера: `basename` строится из BASE_URL сборки, чтобы deep links
 * работали в подпапке (`/thedachnik/app/…`) и не работали мимо неё.
 */
export function routerBasename(): string {
  return basenameFrom((import.meta as { env?: { BASE_URL?: string } }).env?.BASE_URL);
}

/** Нормализация BASE_URL: `./` и `/` → `/`, `/app/` → `/app`, `/a/b/` → `/a/b`. */
export function basenameFrom(raw: string | undefined): string {
  if (!raw || raw === './') return '/';
  const trimmed = raw.replace(/^\/+/gu, '').replace(/\/+$/gu, '');
  return trimmed ? `/${trimmed}` : '/';
}
