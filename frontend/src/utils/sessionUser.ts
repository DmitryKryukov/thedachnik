// Имя текущей сессии: ключ скоупа кэша доски (у каждого пользователя
// свой кэш в браузере). Пароль на фронтенде больше не хранится — код
// проверяет только сервер. Общий модуль, чтобы authApi и boardRepository
// читали сессию без циклических импортов.
const USER_KEY = 'dk_user';
export const mcpCacheKey = (user: string) => 'dk_mcp_tokens:' + user;

export function saveSessionUser(name: string): void {
  try {
    const previous = sessionUserName();
    if (previous && previous !== name) localStorage.removeItem(mcpCacheKey(previous));
    localStorage.removeItem(mcpCacheKey(name));
    localStorage.setItem(USER_KEY, JSON.stringify({ name }));
  } catch {
    // Кэш-ключ — best effort: без него кэш доски просто не используется.
  }
}

export function clearSessionUser(): void {
  try {
    const user = sessionUserName();
    if (user) localStorage.removeItem(mcpCacheKey(user));
    localStorage.removeItem(USER_KEY);
  } catch {
    // Нет окружения — нет и ключа.
  }
}

export function sessionUserName(): string | null {
  try {
    const raw = localStorage.getItem(USER_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed === 'object' &&
      parsed !== null &&
      typeof (parsed as { name?: unknown }).name === 'string'
    ) {
      return (parsed as { name: string }).name;
    }
  } catch {
    // Битая запись эквивалентна отсутствию сессии.
  }
  return null;
}
