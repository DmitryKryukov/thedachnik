import { useLayoutEffect, useRef, useState } from 'react';
import { useTranslation, type TranslationKey } from '../../i18n/LangContext';
import { useTextOverflow } from '../../hooks/useTextOverflow';
import { useMotion } from '../../hooks/useMotion';
import { useCopyFeedback } from '../../hooks/useCopyFeedback';
import { ApiError } from '../../utils/api';
import { activeBoardOf, getRegistry } from '../../utils/boardRepository';
import type { CreatedMcpToken, createMcpToken } from '../../utils/mcpTokensApi';
import { FormField } from '../FormField/FormField';
import { TokenAurora } from '../Graphics/TokenAurora';
import { IconCheck, IconCopy } from '../Icons';
import { ConfirmModal } from './ConfirmModal';

const lifetimes = [
  [1, 'settings.mcpDay'],
  [30, 'settings.mcpMonth'],
  [90, 'settings.mcpQuarter'],
  [365, 'settings.mcpYear'],
] as const;

interface McpTokenModalProps {
  open: boolean;
  busy: boolean;
  issued: CreatedMcpToken | null;
  onIssue: (...args: Parameters<typeof createMcpToken>) => Promise<void>;
  onClose: () => void;
}

function BoardLabel({ name }: { name: string }) {
  const { t } = useTranslation();
  const [prefix, suffix] = t('settings.mcpCurrent').split('{{name}}');
  const { ref, overflow: faded } = useTextOverflow(name);

  return (
    <span className="token-form__board" title={faded ? name : undefined}>
      <span>{prefix}</span>
      <span ref={ref} className={`token-form__name${faded ? ' token-form__name--fade' : ''}`}>{name}</span>
      <span>{suffix}</span>
    </span>
  );
}

export function McpTokenModal({ open, busy, issued, onIssue, onClose }: McpTokenModalProps) {
  const { t } = useTranslation();
  const stage = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const form = useRef<HTMLFormElement>(null);
  const action = useRef<HTMLButtonElement>(null);
  const secret = useRef<HTMLElement>(null);
  const { copied, confirmCopy } = useCopyFeedback(action, !!issued);
  const [copyWave, setCopyWave] = useState(0);
  const [manual, setManual] = useState(false);
  const [name, setName] = useState('');
  const [days, setDays] = useState<number>(30);
  // null — начальное состояние формы, до первого переключения прав.
  const [readOnlyChoice, setReadOnly] = useState<boolean | null>(null);
  const readOnly = readOnlyChoice ?? true;
  const [current, setCurrent] = useState(false);
  const [bulk, setBulk] = useState(false);
  const [board, setBoard] = useState<{ id: string; name: string }>();
  const [error, setError] = useState<TranslationKey | null>(null);
  const { motionEnabled } = useMotion();
  const [exitHeight, setExitHeight] = useState<number>();
  const leavingResult = !open && exitHeight !== undefined;
  const result = !!issued || leavingResult;
  const close = () => {
    // Секрет удаляем сразу. На выходе оставляем только фон и размеры
    // последнего кадра, чтобы под ним не мелькала светлая форма.
    if (motionEnabled && issued) setExitHeight(stage.current?.offsetHeight);
    onClose();
  };
  const nameError = error === 'settings.mcpTokenNameTooLong';

  useLayoutEffect(() => {
    if (!open) {
      if (exitHeight !== undefined) {
        const timer = window.setTimeout(() => setExitHeight(undefined), 220);
        return () => window.clearTimeout(timer);
      }
      return;
    }
    setExitHeight(undefined);
    const active = activeBoardOf(getRegistry());
    setBoard(active && { id: active.id, name: active.name });
    setError(null);
    setName('');
    setDays(30);
    setReadOnly(null);
    setCurrent(false);
    setBulk(false);
  }, [open, exitHeight]);

  useLayoutEffect(() => {
    if (form.current) form.current.inert = busy || !!issued;
    if (issued) action.current?.focus({ preventScroll: true });
    else if (!busy && nameError) input.current?.focus();
    if (!issued) {
      setManual(false);
      setCopyWave(0);
    }
  }, [busy, issued, nameError]);

  const copy = async () => {
    const code = secret.current;
    if (!issued || !code) return;
    try {
      await navigator.clipboard.writeText(issued.secret);
      if (secret.current !== code) return;
      setManual(false);
      confirmCopy();
      // Повторное копирование запускает волну и пока видна галочка.
      setCopyWave((wave) => wave + 1);
    } catch {
      if (secret.current !== code) return;
      window.getSelection()?.selectAllChildren(code);
      setManual(true);
    }
  };

  const issue = async () => {
    if (busy || issued) return;
    setError(null);
    try {
      await onIssue(name.trim() || t('settings.mcpTokenDefaultName'), readOnly, {
        expiresInDays: days,
        boardIds: current && board ? [board.id] : undefined,
        allowDestructive: !readOnly && bulk,
      });
    } catch (err) {
      if (err instanceof ApiError && err.fieldCode('name') === 'name_too_long') {
        setError('settings.mcpTokenNameTooLong');
      } else if (err instanceof ApiError && err.fieldCode('boardIds')) {
        setError('settings.mcpScopeError');
      } else {
        setError('settings.mcpTokenCreateError');
      }
    }
  };

  return (
    <ConfirmModal
      open={open}
      title={t('settings.mcpTokenTitle')}
      background={(open || leavingResult) && <TokenAurora active={result} stage={stage} action={action} copyWave={copyWave} />}
      confirmRef={action}
      confirmLabel={<>
        <span className="token-submit" aria-hidden={result}>{t('settings.mcpTokenSubmit')}</span>
        {result && (
          <span className="token-copy" aria-live="polite">
            {copied ? <IconCheck aria-hidden="true" /> : <IconCopy aria-hidden="true" />}
            {t(copied ? 'settings.mcpTokenCopied' : 'settings.mcpTokenCopy')}
          </span>
        )}
      </>}
      confirmVariant="primary"
      confirmDisabled={busy}
      firstFieldRef={input}
      onConfirm={issued ? copy : issue}
      onCancel={close}
    >
      <div ref={stage} style={leavingResult ? { height: exitHeight } : undefined}
        className={`token-stage${result ? ' token-stage--issued' : ''}`}>
        <div className="token-stage__form" aria-hidden={result}>
          <form ref={form} className="token-form" autoComplete="off" onSubmit={(event) => {
            event.preventDefault();
            void issue();
          }}>
            <FormField error={nameError ? t(error) : undefined}>
              <span className="field-fade">
                <input
                  ref={input}
                  aria-label={t('settings.mcpTokenPlaceholder')}
                  placeholder={t('settings.mcpTokenPlaceholder')}
                  aria-invalid={nameError}
                  className={`input token-form__input${nameError ? ' input--error' : ''}`}
                  autoComplete="off"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    if (nameError) setError(null);
                  }}
                />
              </span>
            </FormField>

            <FormField as="div" label={t('settings.mcpLifetime')}>
              <div className="settings-chip-group" role="radiogroup" aria-label={t('settings.mcpLifetime')}>
                {lifetimes.map(([value, label]) => (
                  <label key={value} className={`settings-chip token-form__chip${days === value ? ' settings-chip--active' : ''}`}>
                    <input type="radio" name="token-duration" value={value} autoComplete="off"
                      checked={value === days} onChange={() => setDays(value)} />
                    {t(label)}
                  </label>
                ))}
              </div>
            </FormField>

            <div className="token-form__permissions">
              {board && (
                <label className="token-form__switch">
                  <span className="settings-row__label"><BoardLabel name={board.name} /></span>
                  <input id="js-checkbox-mcp-current" type="checkbox" className="settings-switch" autoComplete="off"
                    aria-label={t('settings.mcpCurrent', { name: board.name })}
                    checked={current} onChange={(event) => {
                      setCurrent(event.target.checked);
                      if (error === 'settings.mcpScopeError') setError(null);
                    }} />
                </label>
              )}
              <label className="token-form__switch">
                <span className="settings-row__label">{t('settings.mcpTokenReadOnly')}</span>
                <input id="js-checkbox-mcp-readonly" type="checkbox" className="settings-switch" autoComplete="off"
                  checked={readOnly} onChange={(event) => {
                    setReadOnly(event.target.checked);
                    setBulk(false);
                  }} />
              </label>
              <div className="token-form__danger" aria-hidden={readOnly}
                style={readOnlyChoice === null ? { transition: 'none' } : undefined}>
                <div>
                  <label className="token-form__switch">
                    <span className="settings-row__label">{t('settings.mcpBulk')}</span>
                    <input id="js-checkbox-mcp-bulk" type="checkbox" className="settings-switch" autoComplete="off"
                      disabled={readOnly} aria-describedby="mcp-bulk-description"
                      checked={bulk} onChange={(event) => setBulk(event.target.checked)} />
                  </label>
                  <p className="token-form__hint" id="mcp-bulk-description">
                    {t(current ? 'settings.mcpBulkScopedDescription' : 'settings.mcpBulkDescription')}
                  </p>
                </div>
              </div>
            </div>
            {error && !nameError && <p role="alert" className="form-field__error">{t(error)}</p>}
          </form>
        </div>
        <div className="token-stage__result">
          <div>
            {issued && (
              <div className="token-result" role="group" aria-label={t('settings.mcpTokenSecret', { name: issued.token.name })}>
                <code ref={secret} className="token-result__code">{issued.secret}</code>
                {manual ? (
                  <p role="alert" className="form-field__error">{t('settings.mcpTokenCopyError')}</p>
                ) : (
                  <p role="status">{t('settings.mcpTokenSecretCaption')}</p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </ConfirmModal>
  );
}
