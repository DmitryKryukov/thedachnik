import {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { FormField } from '../FormField/FormField';
import { Button } from '../Button/Button';
import { ModalShell } from '../ModalShell/ModalShell';
import { ThemeSelect } from '../ThemeSelect/ThemeSelect';
import { ThemeMode } from '../../types/theme';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';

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

  const closeWithoutSaving = useCallback(() => {
    onThemeChange(themeOnOpenRef.current);
    onClose();
  }, [onThemeChange, onClose]);

  useModalFocus({ open, onClose: closeWithoutSaving, firstFieldRef: nameInputRef });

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

  const handleThemeChange = (next: ThemeMode) => {
    setThemeDraft(next);
    onThemeChange(next);
  };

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

  const handleFormKeyDown = useFormShortcuts(handleSubmit);

  return (
    <ModalShell open={open} title="Настройки" onClose={closeWithoutSaving}>
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <fieldset className="modal-content-group">
          <FormField error={nameError}>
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

          <FormField>
            <input
              className="input"
              type="password"
              placeholder="Новый пароль"
              autoComplete="off"
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </FormField>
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
    </ModalShell>
  );
}
