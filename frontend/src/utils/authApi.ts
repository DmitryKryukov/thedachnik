import { ApiError, apiDelete, apiGet, apiPatch, apiPost } from './api';
import { clearSessionUser, saveSessionUser } from './sessionUser';

export interface SessionUser {
  name: string;
}

function toSessionUser(payload: unknown): SessionUser {
  const user =
    typeof payload === 'object' && payload !== null
      ? (payload as { user?: { name?: unknown } }).user
      : undefined;
  const name = user && typeof user.name === 'string' ? user.name : '';
  if (!name) throw new ApiError(0, {}, 'server');
  return { name };
}

/** Boot-проверка сессии по cookie; 401 → null. */
export async function fetchSessionUser(): Promise<SessionUser | null> {
  try {
    return toSessionUser(await apiGet('/user'));
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}

/**
 * Регистрация: имя уникально без учёта регистра, код — ровно 6 цифр.
 * Бросает ApiError с пофилдовыми кодами (name_taken, code_invalid, …).
 */
export async function registerUser(name: string, code: string): Promise<SessionUser> {
  const user = toSessionUser(await apiPost('/register', { name, code }));
  saveSessionUser(user.name);
  return user;
}

/** Вход: общая ошибка invalid_credentials на поле code. */
export async function loginUser(name: string, code: string): Promise<SessionUser> {
  const user = toSessionUser(await apiPost('/login', { name, code }));
  saveSessionUser(user.name);
  return user;
}

export async function logoutUser(): Promise<void> {
  try {
    await apiPost('/logout');
  } finally {
    clearSessionUser();
  }
}

/** Смена имени и/или кода; возвращает актуальное имя. */
export async function updateProfile(
  name: string,
  code?: string,
): Promise<SessionUser> {
  const body: Record<string, string> = { name };
  if (code !== undefined) body.code = code;
  const user = toSessionUser(await apiPatch('/profile', body));
  saveSessionUser(user.name);
  return user;
}

/** Полное удаление аккаунта вместе с доской; сессия закрывается. */
export async function deleteAccount(): Promise<void> {
  try {
    await apiDelete('/account');
  } finally {
    clearSessionUser();
  }
}
