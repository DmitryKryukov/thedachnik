import { ApiError, apiDelete, apiGet, apiPost } from './api';

// Личные токены доступа к MCP-серверу: список, создание (секрет возвращается
// один раз) и отзыв. Ошибки валидации приходят по полям.

export interface McpToken {
  id: string;
  name: string;
  readOnly: boolean;
  allowDestructive: boolean;
  boardIds: string[] | null;
  expiresAt: string | null;
  createdAt: string | null;
  lastUsedAt: string | null;
}

/** Созданный токен: секрет показывается один раз, дальше не восстановить. */
export interface CreatedMcpToken {
  token: McpToken;
  secret: string;
}

function toToken(value: unknown): McpToken {
  const raw =
    typeof value === 'object' && value !== null
      ? (value as Record<string, unknown>)
      : {};
  const { id, name, readOnly, createdAt, lastUsedAt } = raw;
  if (typeof id !== 'string' || typeof name !== 'string') {
    throw new ApiError(0, {}, 'server');
  }
  return {
    id,
    name,
    readOnly: readOnly === true,
    allowDestructive: raw.allowDestructive === true,
    boardIds: Array.isArray(raw.boardIds) ? raw.boardIds.filter((id): id is string => typeof id === 'string') : null,
    expiresAt: typeof raw.expiresAt === 'string' ? raw.expiresAt : null,
    createdAt: typeof createdAt === 'string' ? createdAt : null,
    lastUsedAt: typeof lastUsedAt === 'string' ? lastUsedAt : null,
  };
}

export function toTokenList(payload: unknown): McpToken[] {
  const tokens =
    typeof payload === 'object' && payload !== null
      ? (payload as { tokens?: unknown }).tokens
      : undefined;
  if (!Array.isArray(tokens)) throw new ApiError(0, {}, 'server');
  return tokens.map(toToken);
}

/** Список токенов текущего пользователя. */
export async function fetchMcpTokens(): Promise<McpToken[]> {
  return toTokenList(await apiGet('/mcp-tokens'));
}

/**
 * Создание токена; секрет приходит в ответе и показывается один раз.
 * Пустое название допустимо. Сервер подставит имя по умолчанию.
 */
export async function createMcpToken(
  name = '',
  readOnly = true,
  options: { allowDestructive?: boolean; boardIds?: string[]; expiresInDays?: number } = {},
): Promise<CreatedMcpToken> {
  const payload: unknown = await apiPost('/mcp-tokens', { name, readOnly, ...options });
  const record =
    typeof payload === 'object' && payload !== null
      ? (payload as { token?: unknown; secret?: unknown })
      : {};
  const { secret } = record;
  if (typeof secret !== 'string') throw new ApiError(0, {}, 'server');
  return { token: toToken(record.token), secret };
}

/** Отзыв токена; несуществующий токен — 404 not_found (ApiError). */
export async function revokeMcpToken(id: string): Promise<void> {
  await apiDelete(`/mcp-tokens/${id}`);
}
