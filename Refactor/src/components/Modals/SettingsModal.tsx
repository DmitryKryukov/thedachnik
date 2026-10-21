import {
  FormEvent,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '../Button/Button';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { ConfirmModal } from './ConfirmModal';
import { ThemeSelect } from '../ThemeSelect/ThemeSelect';
import { ThemeMode } from '../../types/theme';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useMotion } from '../../hooks/useMotion';
import { useTranslation } from '../../i18n/LangContext';
import { LangSelect } from '../LangSelect/LangSelect';
import { IconOption, IconShift, IconSkull } from '../Icons';

interface SettingsModalProps {
  open: boolean;
  theme: ThemeMode;
  markCopyOnDuplicate: boolean;
  saveTaskDraftOnClose: boolean;
  altDuplicateEnabled: boolean;
  shiftMergeEnabled: boolean;
  onThemeChange: (theme: ThemeMode) => void;
  onMarkCopyOnDuplicateChange: (value: boolean) => void;
  onSaveTaskDraftOnCloseChange: (value: boolean) => void;
  onAltDuplicateEnabledChange: (value: boolean) => void;
  onShiftMergeEnabledChange: (value: boolean) => void;
  onDeleteArchive: () => void;
  onArchiveAll: () => void;
  onDeleteAllData: () => void;
  onClose: () => void;
}

export function SettingsModal({
  open,
  theme,
  markCopyOnDuplicate,
  saveTaskDraftOnClose,
  altDuplicateEnabled,
  shiftMergeEnabled,
  onThemeChange,
  onMarkCopyOnDuplicateChange,
  onSaveTaskDraftOnCloseChange,
  onAltDuplicateEnabledChange,
  onShiftMergeEnabledChange,
  onDeleteArchive,
  onArchiveAll,
  onDeleteAllData,
  onClose,
}: SettingsModalProps) {
  const [isConfirmArchiveOpen, setIsConfirmArchiveOpen] = useState(false);
  const [isConfirmArchiveAllOpen, setIsConfirmArchiveAllOpen] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  const [themeDraft, setThemeDraft] = useState<ThemeMode>(theme);
  const [markCopyDraft, setMarkCopyDraft] = useState(markCopyOnDuplicate);
  const [saveDraftDraft, setSaveDraftDraft] = useState(saveTaskDraftOnClose);
  const { hotkeysEnabled, setHotkeysEnabled } = useHotkeys();
  const [hotkeysDraft, setHotkeysDraft] = useState(hotkeysEnabled);
  const { motionEnabled, setMotionEnabled } = useMotion();
  const [motionDraft, setMotionDraft] = useState(motionEnabled);
  const [notificationsDraft, setNotificationsDraft] = useState(true);
  const [altDuplicateDraft, setAltDuplicateDraft] = useState(altDuplicateEnabled);
  const [shiftMergeDraft, setShiftMergeDraft] = useState(shiftMergeEnabled);
  const { t } = useTranslation();

  const prevOpenRef = useRef(false);
  // Поля ввода из настроек уехали в модалку «Управление подпиской», поэтому
  // фокусировать на открытии нечего — реф остаётся пустым, а useModalFocus
  // сохраняет прежний фокус и обрабатывает Escape.
  const focusTargetRef = useRef<HTMLElement>(null);

  // Значения применяются сразу при переключении, поэтому отдельное сохранение
  // не нужно: закрытие (крестик/оверлей/Escape/Shift+S) просто закрывает модалку,
  // не откатывая уже применённые настройки.
  useModalFocus({ open, onClose, firstFieldRef: focusTargetRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setIsConfirmArchiveOpen(false);
      setIsConfirmArchiveAllOpen(false);
      setIsConfirmDeleteOpen(false);
      setThemeDraft(theme);
      setMarkCopyDraft(markCopyOnDuplicate);
      setSaveDraftDraft(saveTaskDraftOnClose);
      setHotkeysDraft(hotkeysEnabled);
      setMotionDraft(motionEnabled);
      setAltDuplicateDraft(altDuplicateEnabled);
      setShiftMergeDraft(shiftMergeEnabled);
    }
    prevOpenRef.current = open;
  }, [open, theme, markCopyOnDuplicate, saveTaskDraftOnClose, hotkeysEnabled, motionEnabled, altDuplicateEnabled, shiftMergeEnabled]);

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

  const handleShiftMergeChange = (next: boolean) => {
    setShiftMergeDraft(next);
    onShiftMergeEnabledChange(next);
  };

  const applySave = () => {
    onThemeChange(themeDraft);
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
      <ModalShell
        open={open}
        title={t('settings.title')}
        divider
        className="modal--settings"
        onClose={onClose}
      >
        <form
          className="modal-content settings-modal"
          autoComplete="off"
          onSubmit={handleFormSubmit}
          onKeyDown={handleFormKeyDown}
        >
          <div className="settings-floor settings-floor--selects">
            <div className="settings-row settings-row--selects">
              <LangSelect />
              <ThemeSelect value={themeDraft} onChange={handleThemeChange} />
            </div>
          </div>

          <div className="settings-floor">
            <p className="settings-caption">{t('settings.sectionTracks')}</p>

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-save-draft">
                {t('settings.toggleDraft')}
              </label>
              <input
                id="js-checkbox-save-draft"
                type="checkbox"
                className="settings-switch"
                name="checkbox-save-draft"
                checked={saveDraftDraft}
                onChange={(event) => handleSaveDraftChange(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-mark-copy">
                {t('settings.toggleCopy')}
              </label>
              <input
                id="js-checkbox-mark-copy"
                type="checkbox"
                className="settings-switch"
                name="checkbox-mark-copy"
                checked={markCopyDraft}
                onChange={(event) => handleMarkCopyChange(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row settings-row--dim">
              <label
                className="settings-row__label settings-row__label--with-icon"
                htmlFor="js-checkbox-alt-duplicate"
              >
                {t('settings.toggleAltDuplicate')}
                <IconOption className="settings-row__option-icon" />
              </label>
              <input
                id="js-checkbox-alt-duplicate"
                type="checkbox"
                className="settings-switch"
                name="checkbox-alt-duplicate"
                checked={altDuplicateDraft}
                onChange={(event) => handleAltDuplicateChange(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row settings-row--dim">
              <label
                className="settings-row__label settings-row__label--with-icon"
                htmlFor="js-checkbox-shift-merge"
              >
                {t('settings.toggleShiftMerge')}
                <IconShift className="settings-row__option-icon" />
              </label>
              <input
                id="js-checkbox-shift-merge"
                type="checkbox"
                className="settings-switch"
                name="checkbox-shift-merge"
                checked={shiftMergeDraft}
                onChange={(event) => handleShiftMergeChange(event.target.checked)}
              />
            </div>
          </div>

          <div className="settings-floor">
            <p className="settings-caption">{t('settings.sectionNotifications')}</p>

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-notifications">
                {t('settings.toggleNotifications')}
              </label>
              <input
                id="js-checkbox-notifications"
                type="checkbox"
                className="settings-switch"
                name="checkbox-notifications"
                checked={notificationsDraft}
                onChange={(event) => setNotificationsDraft(event.target.checked)}
              />
            </div>
          </div>

          <div className="settings-floor settings-floor--round-24">
            <p className="settings-caption">{t('settings.sectionAccessibility')}</p>

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-hotkeys">
                {t('settings.toggleHotkeys')}
              </label>
              <input
                id="js-checkbox-hotkeys"
                type="checkbox"
                className="settings-switch"
                name="checkbox-hotkeys"
                checked={hotkeysDraft}
                onChange={(event) => handleHotkeysChange(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-motion">
                {t('settings.toggleAnimation')}
              </label>
              <input
                id="js-checkbox-motion"
                type="checkbox"
                className="settings-switch"
                name="checkbox-motion"
                checked={motionDraft}
                onChange={(event) => handleMotionChange(event.target.checked)}
              />
            </div>
          </div>

          <div className="settings-floor settings-floor--data">
            <p className="settings-caption">{t('settings.sectionData')}</p>

            <div className="settings-row settings-row--actions">
              <button
                type="button"
                className="settings-action"
                onClick={() => setIsConfirmArchiveAllOpen(true)}
              >
                {t('settings.archiveAll')}
              </button>
              <button
                type="button"
                className="settings-action settings-action--danger"
                onClick={() => setIsConfirmArchiveOpen(true)}
              >
                {t('settings.deleteArchive')}
              </button>
              <button
                type="button"
                className="settings-action settings-action--delete"
                onClick={() => setIsConfirmDeleteOpen(true)}
              >
                <IconSkull className="settings-action__icon" />
                {t('settings.deleteAll')}
              </button>
            </div>
          </div>

          <ModalFooter>
            <Button type="button" onClick={onClose} showShortcut shortcut={['esc']}>
              {t('common.close')}
            </Button>
          </ModalFooter>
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
        open={open && isConfirmArchiveAllOpen}
        title={t('confirm.titleArchiveAll')}
        text={t('confirm.textArchiveAll')}
        confirmLabel={t('common.archive')}
        confirmVariant="primary"
        onConfirm={() => {
          onArchiveAll();
          setIsConfirmArchiveAllOpen(false);
        }}
        onCancel={() => setIsConfirmArchiveAllOpen(false)}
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
