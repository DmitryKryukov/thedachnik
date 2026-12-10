// Единый клиент API бэкенда (Laravel, cookie-сессии + CSRF). Ошибки
// валидации приходят кодами (name_taken, invalid_credentials, …) в
// пофилдовых списках — перевод выполняет i18n фронтенда.

// Подпуть API задаётся сборкой (VITE_API_BASE=/thedachnik/api на общем
// хостинге); дефолт — деплой в корень домена, как в dev-прокси.
const API_BASE = import.meta.env.VITE_API_BASE ?? '/api';
const CSRF_COOKIE = 'XSRF-TOKEN';

export type ApiFieldErrors = Record<string, string[]>;

export class ApiError extends Error {
  readonly status: number;
  readonly fieldErrors: ApiFieldErrors;

  constructor(status: number, fieldErrors: ApiFieldErrors, fallback?: string) {
    super(fallback ?? `API error ${status}`);
    this.name = 'ApiError';
    this.status = status;
    this.fieldErrors = fieldErrors;
  }

  /** Код первой ошибки поля (списки кодов приходят от бэкенда). */
  fieldCode(field: string): string | undefined {
    return this.fieldErrors[field]?.[0];
  }
}

// Подписка на «сессия истекла»: слушатели вызываются на любой 401 из API
// (после единственного ретрая 419). Централизованно, чтобы не ловить 401 в
// каждом вызывающем: подписчик переводит приложение на экран входа.
type SessionExpiredListener = () => void;
const sessionExpiredListeners = new Set<SessionExpiredListener>();

export function onSessionExpired(listener: SessionExpiredListener): () => void {
  sessionExpiredListeners.add(listener);
  return () => {
    sessionExpiredListeners.delete(listener);
  };
}

function notifySessionExpired(): void {
  sessionExpiredListeners.forEach((listener) => listener());
}

function readCsrfToken(): string | undefined {
  const entry = document.cookie
    .split('; ')
    .find((item) => item.startsWith(`${CSRF_COOKIE}=`));
  if (!entry) return undefined;
  try {
    return decodeURIComponent(entry.slice(CSRF_COOKIE.length + 1));
  } catch {
    return undefined;
  }
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Гарантирует XSRF-TOKEN cookie перед мутирующим запросом: без неё Laravel
 * отвечает 419 (фронт показывает «Ошибка сервера»). Куку выдаёт любой обычный
 * ответ `/api`; отдельный GET /api/csrf нужен, когда её нет (например, срок
 * жизни истёк на давно открытой вкладке).
 */
async function request(
  method: string,
  path: string,
  body?: unknown,
  keepalive = false,
): Promise<unknown> {
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const safe = method === 'GET' || method === 'HEAD';
  const payload = body === undefined ? undefined : JSON.stringify(body);

  const send = async (): Promise<Response> => {
    const token = readCsrfToken();
    if (token && !safe) headers['X-XSRF-TOKEN'] = token;
    try {
      return await fetch(API_BASE + path, {
        method,
        headers,
        credentials: 'same-origin',
        body: payload,
        // Keepalive — для flush при закрытии/скрытии вкладки.
        keepalive,
      });
    } catch {
      throw new ApiError(0, {}, 'network');
    }
  };

  let response = await send();

  // 419 = CSRF-кука отсутствует или протухла (например, истекла на давно
  // открытой вкладке): догружаем свежую и повторяем запрос один раз.
  if (response.status === 419 && !safe) {
    try {
      await fetch(API_BASE + '/csrf', { credentials: 'same-origin' });
    } catch {
      // Нет сети — повтор честно упадёт с ошибкой.
    }
    response = await send();
  }

  // 401 = сессия истекла (или невалидна): централизованно сообщаем
  // слушателям (useSessionExpiry → экран входа + тост), дальше ошибка
  // уходит вызывающему как обычно. Идемпотентно: повторные 401 безопасны.
  if (response.status === 401) {
    notifySessionExpired();
    throw new ApiError(401, {}, 'unauthorized');
  }

  if (response.ok) {
    if (response.status === 204) return undefined;
    return response.json();
  }
  if (response.status === 422) {
    const payload: unknown = await response.json().catch(() => undefined);
    const fieldErrors = isPlainObject(payload) && isPlainObject(payload.errors)
      ? (payload.errors as ApiFieldErrors)
      : {};
    throw new ApiError(422, fieldErrors);
  }
  throw new ApiError(response.status, {}, 'server');
}

export function apiGet(path: string): Promise<unknown> {
  return request('GET', path);
}

export function apiPost(path: string, body?: unknown, keepalive = false): Promise<unknown> {
  return request('POST', path, body, keepalive);
}

export function apiPut(path: string, body: unknown, keepalive = false): Promise<unknown> {
  return request('PUT', path, body, keepalive);
}

export function apiPatch(path: string, body: unknown): Promise<unknown> {
  return request('PATCH', path, body);
}

export function apiDelete(path: string): Promise<unknown> {
  return request('DELETE', path);
}
