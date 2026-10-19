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
import { ConfirmModal } from './ConfirmModal';
import { ThemeSelect } from '../ThemeSelect/ThemeSelect';
import { ThemeMode } from '../../types/theme';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useMotion } from '../../hooks/useMotion';
import { useTranslation } from '../../i18n/LangContext';
import { LangSelect } from '../LangSelect/LangSelect';

interface SettingsModalProps {
  open: boolean;
  userName: string;
  theme: ThemeMode;
  markCopyOnDuplicate: boolean;
  saveTaskDraftOnClose: boolean;
  altDuplicateEnabled: boolean;
  onThemeChange: (theme: ThemeMode) => void;
  onMarkCopyOnDuplicateChange: (value: boolean) => void;
  onSaveTaskDraftOnCloseChange: (value: boolean) => void;
  onAltDuplicateEnabledChange: (value: boolean) => void;
  onSave: (name: string, password?: string) => void;
  onDeleteArchive: () => void;
  onDeleteAllData: () => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  userName,
  theme,
  markCopyOnDuplicate,
  saveTaskDraftOnClose,
  altDuplicateEnabled,
  onThemeChange,
  onMarkCopyOnDuplicateChange,
  onSaveTaskDraftOnCloseChange,
  onAltDuplicateEnabledChange,
  onSave,
  onDeleteArchive,
  onDeleteAllData,
  onClose,
}: SettingsModalProps) {
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [nameError, setNameError] = useState('');
  const [isConfirmArchiveOpen, setIsConfirmArchiveOpen] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [themeDraft, setThemeDraft] = useState<ThemeMode>(theme);
  const [markCopyDraft, setMarkCopyDraft] = useState(markCopyOnDuplicate);
  const [saveDraftDraft, setSaveDraftDraft] = useState(saveTaskDraftOnClose);
  const { hotkeysEnabled, setHotkeysEnabled } = useHotkeys();
  const [hotkeysDraft, setHotkeysDraft] = useState(hotkeysEnabled);
  const { motionEnabled, setMotionEnabled } = useMotion();
  const [motionDraft, setMotionDraft] = useState(motionEnabled);
  const [notificationsDraft, setNotificationsDraft] = useState(false);
  const [altDuplicateDraft, setAltDuplicateDraft] = useState(altDuplicateEnabled);
  const { t } = useTranslation();

  const themeOnOpenRef = useRef<ThemeMode>(theme);
  const markCopyOnOpenRef = useRef(markCopyOnDuplicate);
  const saveDraftOnOpenRef = useRef(saveTaskDraftOnClose);
  const hotkeysOnOpenRef = useRef(hotkeysEnabled);
  const motionOnOpenRef = useRef(motionEnabled);
  const altDuplicateOnOpenRef = useRef(altDuplicateEnabled);
  const prevOpenRef = useRef(false);
  const nameInputRef = useRef<HTMLInputElement>(null);

  const closeWithoutSaving = useCallback(() => {
    onThemeChange(themeOnOpenRef.current);
    onMarkCopyOnDuplicateChange(markCopyOnOpenRef.current);
    onSaveTaskDraftOnCloseChange(saveDraftOnOpenRef.current);
    onAltDuplicateEnabledChange(altDuplicateOnOpenRef.current);
    setHotkeysEnabled(hotkeysOnOpenRef.current);
    setMotionEnabled(motionOnOpenRef.current);
    onClose();
  }, [onThemeChange, onMarkCopyOnDuplicateChange, onSaveTaskDraftOnCloseChange, onAltDuplicateEnabledChange, setHotkeysEnabled, setMotionEnabled, onClose]);

  useModalFocus({ open, onClose: closeWithoutSaving, firstFieldRef: nameInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setName(userName);
      setPassword('');
      setNameError('');
      setIsConfirmArchiveOpen(false);
      setIsConfirmDeleteOpen(false);
      setThemeDraft(theme);
      themeOnOpenRef.current = theme;
      setMarkCopyDraft(markCopyOnDuplicate);
      markCopyOnOpenRef.current = markCopyOnDuplicate;
      setSaveDraftDraft(saveTaskDraftOnClose);
      saveDraftOnOpenRef.current = saveTaskDraftOnClose;
      setHotkeysDraft(hotkeysEnabled);
      hotkeysOnOpenRef.current = hotkeysEnabled;
      setMotionDraft(motionEnabled);
      motionOnOpenRef.current = motionEnabled;
      setAltDuplicateDraft(altDuplicateEnabled);
      altDuplicateOnOpenRef.current = altDuplicateEnabled;
    }
    prevOpenRef.current = open;
  }, [open, userName, theme, markCopyOnDuplicate, saveTaskDraftOnClose, hotkeysEnabled, motionEnabled, altDuplicateEnabled]);

  const handleThemeChange = (next: ThemeMode) => {
    setThemeDraft(next);
    onThemeChange(next);
  };

  const handleMarkCopyChange = (next: boolean) => {
    setMarkCopyDraft(next);
    onMarkCopyOnDuplicateChange(next);
  };

  const handleSaveDraftChange = (next: boolean) => {
    setSaveDraftDraft(next);
    onSaveTaskDraftOnCloseChange(next);
  };

  const handleHotkeysChange = (next: boolean) => {
    setHotkeysDraft(next);
    setHotkeysEnabled(next);
  };

  const handleMotionChange = (next: boolean) => {
    setMotionDraft(next);
    setMotionEnabled(next);
  };

  const handleAltDuplicateChange = (next: boolean) => {
    setAltDuplicateDraft(next);
    onAltDuplicateEnabledChange(next);
  };

  const applySave = () => {
    if (!name.trim()) {
      setNameError(t('settings.nameError'));
      nameInputRef.current?.focus();
      return false;
    }
    setNameError('');
    onThemeChange(themeDraft);
    onSave(name.trim(), password.trim() || undefined);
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

  return (
    <>
      <ModalShell open={open} title={t('settings.title')} onClose={closeWithoutSaving}>
        <form
          className="modal-content"
          autoComplete="off"
          onSubmit={handleFormSubmit}
          onKeyDown={handleFormKeyDown}
        >
          <fieldset className="modal-content-group">
            <FormField label={t('settings.nameLabel')} error={nameError}>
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
                placeholder={t('settings.passwordPlaceholder')}
                autoComplete="off"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
              />
            </FormField>
          </fieldset>

          <fieldset className="modal-content-group">
            <div className="modal-content-toogle-group">
              <label className="toggle__label" htmlFor="js-checkbox-mark-copy">
                {t('settings.toggleCopy')}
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

            <div className="modal-content-toogle-group">
              <label className="toggle__label" htmlFor="js-checkbox-alt-duplicate">
                {t('settings.toggleAltDuplicate')}
              </label>
              <input
                id="js-checkbox-alt-duplicate"
                type="checkbox"
                className="toggle"
                name="checkbox-alt-duplicate"
                checked={altDuplicateDraft}
                onChange={(event) => handleAltDuplicateChange(event.target.checked)}
              />
            </div>
          </fieldset>

          <fieldset className="modal-content-group">
            <div className="modal-content-toogle-group">
              <label className="toggle__label" htmlFor="js-checkbox-save-draft">
                {t('settings.toggleDraft')}
              </label>
              <input
                id="js-checkbox-save-draft"
                type="checkbox"
                className="toggle"
                name="checkbox-save-draft"
                checked={saveDraftDraft}
                onChange={(event) => handleSaveDraftChange(event.target.checked)}
              />
            </div>

            <div className="modal-content-toogle-group">
              <label className="toggle__label" htmlFor="js-checkbox-hotkeys">
                {t('settings.toggleHotkeys')}
              </label>
              <input
                id="js-checkbox-hotkeys"
                type="checkbox"
                className="toggle"
                name="checkbox-hotkeys"
                checked={hotkeysDraft}
                onChange={(event) => handleHotkeysChange(event.target.checked)}
              />
            </div>

            <div className="modal-content-toogle-group">
              <label className="toggle__label" htmlFor="js-checkbox-motion">
                {t('settings.toggleAnimation')}
              </label>
              <input
                id="js-checkbox-motion"
                type="checkbox"
                className="toggle"
                name="checkbox-motion"
                checked={!motionDraft}
                onChange={(event) => handleMotionChange(!event.target.checked)}
              />
            </div>

            <div className="modal-content-toogle-group">
              <label className="toggle__label" htmlFor="js-checkbox-notifications">
                {t('settings.toggleNotifications')}
              </label>
              <input
                id="js-checkbox-notifications"
                type="checkbox"
                className="toggle"
                name="checkbox-notifications"
                checked={notificationsDraft}
                onChange={(event) => setNotificationsDraft(event.target.checked)}
              />
            </div>
          </fieldset>

          <fieldset className="modal-content-group">
            <ThemeSelect value={themeDraft} onChange={handleThemeChange} />
          </fieldset>

          <fieldset className="modal-content-group">
            <LangSelect />
          </fieldset>

          <fieldset className="modal-content-group">
            <Button
              type="button"
              variant="danger"
              onClick={() => setIsConfirmArchiveOpen(true)}
            >
              {t('settings.deleteArchive')}
            </Button>
          </fieldset>

          <fieldset className="modal-content-group">
            <Button
              type="button"
              variant="danger"
              onClick={() => setIsConfirmDeleteOpen(true)}
            >
              {t('settings.deleteAll')}
            </Button>
          </fieldset>

          <footer className="modal-footer">
            <Button type="submit" showShortcut>
              {t('common.save')}
            </Button>
          </footer>
        </form>
      </ModalShell>

      <ConfirmModal
        open={open && isConfirmArchiveOpen}
        title={t('confirm.titleArchive')}
        text={t('confirm.textArchive')}
        onConfirm={() => {
          onDeleteArchive();
          setIsConfirmArchiveOpen(false);
        }}
        onCancel={() => setIsConfirmArchiveOpen(false)}
      />

      <ConfirmModal
        open={open && isConfirmDeleteOpen}
        title={t('confirm.titleAllData')}
        text={t('confirm.textAllData')}
        onConfirm={onDeleteAllData}
        onCancel={() => setIsConfirmDeleteOpen(false)}
      />
    </>
  );
}
