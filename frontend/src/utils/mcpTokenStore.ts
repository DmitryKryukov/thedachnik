import { ApiError } from './api';
import { fetchMcpTokens, revokeMcpToken, toTokenList, type McpToken } from './mcpTokensApi';
import { mcpCacheKey, sessionUserName } from './sessionUser';

function readCache(key: string): McpToken[] | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const tokens = toTokenList(JSON.parse(raw));
    const ids = new Set(tokens.map(({ id }) => id));
    if (ids.size !== tokens.length || tokens.some(({ id }) => !/^[\w-]+$/.test(id))) return null;
    return tokens;
  } catch {
    return null;
  }
}

export interface TokenSnapshot {
  tokens: McpToken[] | null;
  listError: boolean;
  revokeError: boolean;
}

// Один экземпляр на авторизованную сессию. Меню и настройки делят запрос,
// но секрет из POST здесь никогда не хранится.
export class McpTokenStore {
  private readonly key: string;
  private tokens: McpToken[] | null;
  private readonly pending = new Set<string>();
  private listError = false;
  private revokeError = false;
  private request?: Promise<void>;
  private prefetchedUntil = 0;
  private notify?: (snapshot: TokenSnapshot) => void;
  private active = true;

  constructor(user: string) {
    this.key = mcpCacheKey(user);
    this.tokens = readCache(this.key);
  }

  mount = () => {
    this.active = true;
    return () => {
      this.active = false;
      this.request = undefined;
    };
  };

  private snapshot(): TokenSnapshot {
    // До подтверждения DELETE исходные строки остаются на своих местах.
    const tokens = this.tokens?.filter(({ id }) => !this.pending.has(id)) ?? null;
    return { tokens, listError: this.listError, revokeError: this.revokeError };
  }

  private publish() {
    if (!this.active) return;
    const snapshot = this.snapshot();
    // Сессия в соседней вкладке могла смениться, пока шёл запрос.
    const owner = sessionUserName();
    if (owner && mcpCacheKey(owner) !== this.key) {
      this.tokens = null;
      this.listError = true;
      this.notify?.(this.snapshot());
      return;
    }
    if (snapshot.tokens && owner) {
      try {
        localStorage.setItem(this.key, JSON.stringify({ tokens: snapshot.tokens }));
      } catch {
        // При отключённом хранилище работает кэш в памяти.
      }
    }
    this.notify?.(snapshot);
  }

  private refresh() {
    if (this.request || !this.active) return;
    const request = fetchMcpTokens().then((tokens) => {
      if (this.request !== request) return;
      this.tokens = tokens;
      this.listError = false;
      if (!this.notify) this.prefetchedUntil = performance.now() + 15_000;
    }, () => {
      if (this.request === request) this.listError = true;
    }).finally(() => {
      if (this.request !== request) return;
      this.request = undefined;
      this.publish();
    });
    this.request = request;
  }

  prefetch = () => {
    if (!this.notify && performance.now() >= this.prefetchedUntil) this.refresh();
  };

  watch(listener: (snapshot: TokenSnapshot) => void) {
    this.notify = listener;
    this.listError = false;
    listener(this.snapshot());
    if (performance.now() >= this.prefetchedUntil) this.refresh();
    this.prefetchedUntil = 0;
    return () => {
      this.notify = undefined;
      this.revokeError = false;
    };
  }

  add(token: McpToken) {
    if (!this.active) return;
    const refresh = !!this.request || !this.tokens || this.listError;
    this.request = undefined;
    this.tokens = [...(this.tokens ?? []).filter((item) => item.id !== token.id), token];
    this.publish();
    if (refresh) this.refresh();
  }

  async revoke(id: string) {
    if (this.pending.has(id)) return;
    this.pending.add(id);
    this.revokeError = false;
    this.publish();
    let removed = true;
    try {
      await revokeMcpToken(id);
    } catch (error) {
      removed = error instanceof ApiError && error.status === 404;
    }
    this.pending.delete(id);
    if (!this.active) return;
    // Ответ GET, начатого до DELETE, не должен вернуть отозванную строку.
    const refresh = !!this.request;
    this.request = undefined;
    if (removed) this.tokens = this.tokens?.filter((token) => token.id !== id) ?? null;
    else this.revokeError = true;
    this.publish();
    if (refresh || !removed) this.refresh();
  }
}
