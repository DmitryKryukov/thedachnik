import { useTextOverflow } from '../../hooks/useTextOverflow';
import { useTranslation } from '../../i18n/LangContext';
import type { McpToken } from '../../utils/mcpTokensApi';
import { formatTokenExpiry, formatTokenUsage } from '../../utils/mcpTokenDates';
import { IconTrash } from '../Icons';
import { Tooltip } from '../Tooltip/Tooltip';

interface McpTokenListProps {
  tokens: McpToken[];
  busy: boolean;
  loading: boolean;
  listError: boolean;
  revokeError: boolean;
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

export function McpTokenList({
  tokens, busy, loading, listError, revokeError, onCreate, onRevoke,
}: McpTokenListProps) {
  const { t, lang } = useTranslation();
  const today = new Date();
  const empty = !tokens.length && !loading && !listError;

  return (
    <section className="settings-floor settings-floor--mcp" aria-label={t('settings.mcpTokens')}>
      <h3 className={`settings-caption${empty ? ' settings-caption--empty' : ''}`}>
        {t(empty ? 'settings.mcpEmpty' : 'settings.mcpTokens')}
      </h3>
      {revokeError && <p role="alert" className="settings-row__desc">{t('settings.mcpRevokeError')}</p>}
      {listError && <p role="alert" className="settings-row__desc">{t('settings.mcpTokenListError')}</p>}
      {!tokens.length && loading && !listError && (
        <p role="status" className="settings-row__desc">{t('settings.mcpTokenLoading')}</p>
      )}

      {tokens.length ? (
        <ul className="mcp-tokens">
          {tokens.map((token) => {
            const boards = token.boardIds?.length ?? 0;
            return (
              <li key={token.id}>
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
              </li>
            );
          })}
        </ul>
      ) : <div className="settings-divider" />}

      <button type="button" className="mcp-create" disabled={busy} onClick={onCreate}>
        {t('settings.mcpTokenCreate')}
      </button>
    </section>
  );
}
