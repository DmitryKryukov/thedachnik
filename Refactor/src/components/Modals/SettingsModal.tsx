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
  markCopyOnDuplicate: boolean;
  onThemeChange: (theme: ThemeMode) => void;
  onMarkCopyOnDuplicateChange: (value: boolean) => void;
  onSave: (name: string, password?: string) => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  userName,
  theme,
  markCopyOnDuplicate,
  onThemeChange,
  onMarkCopyOnDuplicateChange,
  onSave,
  onClose,
}: SettingsModalProps) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [nameError, setNameError] = useState('');
  const [themeDraft, setThemeDraft] = useState<ThemeMode>(theme);
  const [markCopyDraft, setMarkCopyDraft] = useState(markCopyOnDuplicate);

  const themeOnOpenRef = useRef<ThemeMode>(theme);
  const markCopyOnOpenRef = useRef(markCopyOnDuplicate);
  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const closeWithoutSaving = useCallback(() => {
    onThemeChange(themeOnOpenRef.current);
    onMarkCopyOnDuplicateChange(markCopyOnOpenRef.current);
    onClose();
  }, [onThemeChange, onMarkCopyOnDuplicateChange, onClose]);

  useModalFocus({ open, onClose: closeWithoutSaving, firstFieldRef: nameInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName(userName);
      setPassword('');
      setNameError('');
      setThemeDraft(theme);
      themeOnOpenRef.current = theme;
      setMarkCopyDraft(markCopyOnDuplicate);
      markCopyOnOpenRef.current = markCopyOnDuplicate;
    }
    prevOpenRef.current = open;
  }, [open, userName, theme, markCopyOnDuplicate]);

  const handleThemeChange = (next: ThemeMode) => {
    setThemeDraft(next);
    onThemeChange(next);
  };

  const handleMarkCopyChange = (next: boolean) => {
    setMarkCopyDraft(next);
    onMarkCopyOnDuplicateChange(next);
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
          <FormField label="Имя пользователя" error={nameError}>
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
          <div className="modal-content-toogle-group">
            <label className="toggle__label" htmlFor="js-checkbox-mark-copy">
              Добавлять «копия» при дублировании
            </label>
            <input
              id="js-checkbox-mark-copy"
              type="checkbox"
              className="toggle"
              name="checkbox-mark-copy"
              checked={markCopyDraft}
              onChange={(event) => handleMarkCopyChange(event.target.checked)}
            />
          </div>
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
