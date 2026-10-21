import type {
  ClipboardEvent,
  FormEvent,
  KeyboardEvent,
} from 'react';
import { useEffect, useRef, useState } from 'react';
import { FormField } from '../FormField/FormField';
import { Button } from '../Button/Button';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useTranslation } from '../../i18n/LangContext';

const CODE_LENGTH = 6;

interface SubscriptionModalProps {
  open: boolean;
  userName: string;
  onSave: (name: string, password?: string) => void;
  onClose: () => void;
}

const emptyCode = (): string[] =>
  Array.from({ length: CODE_LENGTH }, () => '');

export function SubscriptionModal({
  open,
  userName,
  onSave,
  onClose,
}: SubscriptionModalProps) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState('');
  const [digits, setDigits] = useState<string[]>(emptyCode);
  const [codeError, setCodeError] = useState('');

  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const codeRefs = useRef<(HTMLInputElement | null)[]>([]);

  useModalFocus({ open, onClose, firstFieldRef: nameInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName(userName);
      setNameError('');
      setDigits(emptyCode());
      setCodeError('');
    }
    prevOpenRef.current = open;
  }, [open, userName]);

  const handleCodeChange = (index: number, raw: string) => {
    const value = raw.replace(/\D/g, '');
    if (codeError) setCodeError('');
    if (!value) {
      const next = [...digits];
      next[index] = '';
      setDigits(next);
      return;
    }
    const next = [...digits];
    next[index] = value.slice(-1);
    setDigits(next);
    if (index < CODE_LENGTH - 1) {
      codeRefs.current[index + 1]?.focus({ preventScroll: true });
    }
  };

  const handleCodeKeyDown = (
    index: number,
    event: KeyboardEvent<HTMLInputElement>,
  ) => {
    const isDigit =
      /^[0-9]$/.test(event.key) &&
      !event.metaKey &&
      !event.ctrlKey &&
      !event.altKey;
    if (isDigit) {
      // Заполненное поле с maxLength=1 не пропустит событие ввода, поэтому
      // цифру заменяем вручную — как на экране входа.
      const field = codeRefs.current[index];
      if (field?.value) {
        event.preventDefault();
        handleCodeChange(index, event.key);
      }
      return;
    }
    if (event.key !== 'Backspace') return;
    const field = codeRefs.current[index];
    if (!field?.value) {
      event.preventDefault();
      const prev = index - 1;
      if (prev >= 0) {
        setDigits((current) => {
          const next = [...current];
          next[prev] = '';
          return next;
        });
        codeRefs.current[prev]?.focus({ preventScroll: true });
      }
    }
  };

  const handleCodePaste =
    (index: number) => (event: ClipboardEvent<HTMLInputElement>) => {
      const text = event.clipboardData.getData('text').replace(/\D/g, '');
      if (!text) return;
      event.preventDefault();
      if (codeError) setCodeError('');
      const next = [...digits];
      for (let i = 0; i < text.length && index + i < CODE_LENGTH; i += 1) {
        next[index + i] = text[i];
      }
      setDigits(next);
      const last = Math.min(index + text.length, CODE_LENGTH) - 1;
      codeRefs.current[Math.max(0, last)]?.focus({ preventScroll: true });
    };

  const applySave = () => {
    if (!name.trim()) {
      setNameError(t('subscription.nameError'));
      nameInputRef.current?.focus();
      return false;
    }
    setNameError('');
    const code = digits.join('');
    if (code.length > 0 && code.length < CODE_LENGTH) {
      setCodeError(t('subscription.codeError'));
      const firstEmpty = digits.findIndex((digit) => digit === '');
      codeRefs.current[firstEmpty >= 0 ? firstEmpty : 0]?.focus({
        preventScroll: true,
      });
      return false;
    }
    setCodeError('');
    onSave(name.trim(), code || undefined);
    return true;
  };

  const handleSubmit = () => {
    if (applySave()) onClose();
  };

  const handleSaveKeepOpen = () => {
    applySave();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  const renderBlock = (start: number) => (
    <span className="auth-code__block">
      {digits.slice(start, start + 3).map((digit, offset) => {
        const index = start + offset;
        return (
          <span
            key={index}
            className="auth-code__field"
            data-filled={Boolean(digit)}
          >
            <input
              ref={(element) => {
                codeRefs.current[index] = element;
              }}
              className="auth-code__input"
              type="text"
              inputMode="numeric"
              autoComplete="off"
              maxLength={1}
              aria-label={t('auth.digitAria', { number: index + 1 })}
              value={digit}
              onChange={(event) => handleCodeChange(index, event.target.value)}
              onKeyDown={(event) => handleCodeKeyDown(index, event)}
              onPaste={handleCodePaste(index)}
            />
            <span className="auth-code__dot" />
          </span>
        );
      })}
    </span>
  );

  return (
    <ModalShell open={open} title={t('subscription.title')} onClose={onClose}>
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <fieldset className="modal-content-group">
          <FormField label={t('subscription.nameLabel')} error={nameError}>
            <input
              ref={nameInputRef}
              className="input"
              maxLength={20}
              autoComplete="off"
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                if (nameError) setNameError('');
              }}
            />
          </FormField>

          <FormField as="div" label={t('subscription.passwordLabel')} error={codeError}>
            <div className="auth-code subscription-code">
              <div className="auth-code__row">
                {renderBlock(0)}
                {renderBlock(3)}
              </div>
            </div>
          </FormField>
        </fieldset>

        <ModalFooter>
          <Button type="submit" showShortcut>
            {t('common.save')}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}