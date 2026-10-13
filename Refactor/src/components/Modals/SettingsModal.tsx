import { FormEvent, KeyboardEvent, useCallback, useEffect, useRef, useState } from 'react';
import { FormField } from '../FormField/FormField';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { Button } from '../Button/Button';
import { IconCross } from '../Icons';
import { ThemeSelect } from '../ThemeSelect/ThemeSelect';
import { ThemeMode } from '../../types/theme';

interface SettingsModalProps {
  open: boolean;
  userName: string;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
  onSave: (name: string, password?: string) => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  userName,
  theme,
  onThemeChange,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [nameError, setNameError] = useState('');
  const [themeDraft, setThemeDraft] = useState<ThemeMode>(theme);

  const themeOnOpenRef = useRef<ThemeMode>(theme);
  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);
  const passwordInputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (wrapperRef.current) {
      wrapperRef.current.inert = !open;
    }
  }, [open]);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName(userName);
      setPassword('');
      setNameError('');
      setThemeDraft(theme);
      themeOnOpenRef.current = theme;
    }
    prevOpenRef.current = open;
  }, [open, userName, theme]);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement;
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus?.();
      previousFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = requestAnimationFrame(() => {
      nameInputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(focusTimer);
  }, [open, isDesktop]);

  const handleThemeChange = (next: ThemeMode) => {
    setThemeDraft(next);
    onThemeChange(next);
  };

  const closeWithoutSaving = useCallback(() => {
    onThemeChange(themeOnOpenRef.current);
    onClose();
  }, [onThemeChange, onClose]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeWithoutSaving();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, closeWithoutSaving]);

  const handleSubmit = () => {
    let hasError = false;

    if (!name.trim()) {
      setNameError('Имя пользователя не может быть пустым');
      nameInputRef.current?.focus();
      hasError = true;
    } else {
      setNameError('');
    }

    if (hasError) return;

    onThemeChange(themeDraft);
    onSave(name.trim(), password.trim() || undefined);
    onClose();
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && event.key === 'Enter') {
      event.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`modal-wrapper${open ? ' modal-wrapper--open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label="Настройки"
      aria-hidden={!open}
    >
      <div className="modal-wrapper__overlay" onClick={closeWithoutSaving} />
      <div className="modal">
        <header className="modal-header">
          <h2 className="modal__title">Настройки</h2>
          <button
            type="button"
            className="modal__close"
            aria-label="Закрыть"
            onClick={closeWithoutSaving}
          >
            <IconCross />
          </button>
        </header>

        <form
          className="modal-content"
          autoComplete="off"
          onSubmit={handleFormSubmit}
          onKeyDown={handleFormKeyDown}
        >
          <fieldset className="modal-content-group">
            <FormField label="Имя пользователя" error={nameError}>
              <input
                ref={nameInputRef}
                className="input"
                placeholder="Имя пользователя"
                maxLength={20}
                autoComplete="off"
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (nameError) setNameError('');
                }}
              />
            </FormField>

            <input
              ref={passwordInputRef}
              className="input"
              type="password"
              placeholder="Новый пароль"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </fieldset>

          <fieldset className="modal-content-group">
            <ThemeSelect value={themeDraft} onChange={handleThemeChange} />
          </fieldset>

          <footer className="modal-footer">
            <Button type="submit" showShortcut>
              Сохранить
            </Button>
          </footer>
        </form>
      </div>
    </div>
  );
}