import { useLayoutEffect, useState, type CSSProperties } from 'react';
import type { TokenSnapshot } from '../../utils/mcpTokenStore';
import { useTextOverflow } from '../../hooks/useTextOverflow';
import { useTranslation } from '../../i18n/LangContext';
import type { McpToken } from '../../utils/mcpTokensApi';
import { formatTokenExpiry, formatTokenUsage } from '../../utils/mcpTokenDates';
import { IconTrash } from '../Icons';
import { Tooltip } from '../Tooltip/Tooltip';

interface McpTokenListProps extends TokenSnapshot {
  animate: boolean;
  busy: boolean;
  onCreate: () => void;
  onRevoke: (token: McpToken) => void;
}

function TokenName({ name }: { name: string }) {
  const { ref, overflow: faded } = useTextOverflow(name);

  return (
    <span ref={ref} className={`mcp-token__name${faded ? ' mcp-token__name--fade' : ''}`} title={faded ? name : undefined}>
      {name}
    </span>
  );
}

function TokenStatus({ kind, label, count }: {
  kind: 'danger' | 'read' | 'one' | 'multiple';
  label: string;
  count?: number;
}) {
  return (
    <Tooltip label={label} contrast delayMs={300}>
      <span tabIndex={0} role="img" aria-label={label} className={`mcp-token__status mcp-token__status--${kind}`}>
        {count}
      </span>
    </Tooltip>
  );
}

interface TokenRow {
  token: McpToken;
  phase?: 'enter' | 'exit';
  delay?: number;
}

// Строка, которой уже нет в данных, остаётся только на время схлопывания.
// При отмене отзыва сохраняем DOM-узел по id и разворачиваем его обратно.
function useTokenRows(tokens: McpToken[] | null, animate: boolean) {
  const [rows, setRows] = useState<TokenRow[]>([]);
  useLayoutEffect(() => {
    setRows((previous) => {
      if (!animate || !tokens) return (tokens ?? []).map((token) => ({ token }));
      const old = new Map(previous.map((row) => [row.token.id, row]));
      // Считаем только новые строки. Даже в длинном списке последняя
      // начнёт раскрываться не позднее чем через секунду.
      const added = tokens.filter(({ id }) => !old.has(id) || old.get(id)?.phase === 'exit').length;
      const interval = Math.min(140, 1000 / Math.max(1, added - 1));
      let entering = 0;
      const next = tokens.map((token): TokenRow => {
        const row = old.get(token.id);
        old.delete(token.id);
        if (row && row.phase !== 'exit') return { ...row, token };
        return { token, phase: 'enter', delay: entering++ * interval };
      });
      previous.forEach((row, index) => {
        if (old.has(row.token.id)) next.splice(index, 0, { token: row.token, phase: 'exit' });
      });
      return next;
    });
  }, [tokens, animate]);

  const finish = (id: string) => setRows((current) =>
    current.filter((row) => row.token.id !== id || row.phase !== 'exit'));
  return { rows, finish };
}

export function McpTokenList({
  tokens, busy, animate, listError, revokeError, onCreate, onRevoke,
}: McpTokenListProps) {
  const { t, lang } = useTranslation();
  const today = new Date();
  const loading = tokens === null && !listError;
  const empty = tokens?.length === 0;
  const { rows, finish } = useTokenRows(tokens, animate);

  return (
    <section className="settings-floor settings-floor--mcp" aria-label={t('settings.mcpTokens')}
      aria-busy={loading} data-animate={animate}>
      <h3 className="settings-caption">
        <span key={empty ? 'empty' : 'title'} className={loading ? 'mcp-shimmer' : undefined}>
          {t(empty ? 'settings.mcpEmpty' : 'settings.mcpTokens')}
        </span>
      </h3>
      {revokeError && <p role="alert" className="settings-row__desc">{t('settings.mcpRevokeError')}</p>}
      {listError && <p role="alert" className="settings-row__desc">{t('settings.mcpTokenListError')}</p>}
      <div className="mcp-gap" aria-hidden="true">
        {!tokens?.length && <div className="settings-divider" />}
      </div>
      {rows.length > 0 && (
        <ul className="mcp-tokens">
          {rows.map(({ token, phase, delay }) => {
            const boards = token.boardIds?.length ?? 0;
            return (
              <li key={token.id} data-phase={phase} aria-hidden={phase === 'exit' || undefined}
                style={{ '--mcp-delay': (delay ?? 0) + 'ms' } as CSSProperties}
                ref={(node) => { if (node) node.inert = phase === 'exit'; }}
                onAnimationEnd={(event) => {
                  if (event.animationName === 'mcp-collapse') finish(token.id);
                }}>
                <div className="mcp-token-wrap">
                  <div className="mcp-token" tabIndex={-1}>
                    <span className="mcp-token__star" aria-hidden="true" />

                    <div className="mcp-token__title">
                      <TokenName name={token.name} />
                      {token.allowDestructive && <TokenStatus kind="danger" label={t('settings.mcpBulkLabel')} />}
                      {token.readOnly && <TokenStatus kind="read" label={t('settings.mcpTokenReadOnly')} />}
                      {boards === 1 && <TokenStatus kind="one" label={t('settings.mcpOneBoard')} />}
                      {boards > 1 && <TokenStatus kind="multiple" count={boards} label={t('settings.mcpScoped')} />}
                    </div>

                    <Tooltip label={t('settings.mcpTokenRevoke')} contrast delayMs={300}>
                      <button
                        type="button"
                        className="mcp-token__revoke"
                        disabled={busy}
                        aria-label={`${t('settings.mcpTokenRevoke')} · ${token.name}`}
                        onClick={() => onRevoke(token)}
                      >
                        <IconTrash width={20} height={20} aria-hidden="true" />
                      </button>
                    </Tooltip>

                    <div className="mcp-token__meta">
                      {token.expiresAt ? (
                        <time dateTime={token.expiresAt}>
                          {t('settings.mcpExpires', { date: formatTokenExpiry(token.expiresAt, lang, today) })}
                        </time>
                      ) : t('settings.mcpNoExpiry')}
                      <span aria-hidden="true">·</span>
                      {token.lastUsedAt ? (
                        <time dateTime={token.lastUsedAt}>
                          {t('settings.mcpTokenLastUsed', { when: formatTokenUsage(token.lastUsedAt, lang, today) })}
                        </time>
                      ) : t('settings.mcpTokenNever')}
                    </div>
                  </div>
                  <div className="settings-divider" />
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <button type="button" className="mcp-create" disabled={busy} onClick={onCreate}>
        {t('settings.mcpTokenCreate')}
      </button>
    </section>
  );
}
