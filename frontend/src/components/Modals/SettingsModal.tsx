import {
  FormEvent,
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { Button } from '../Button/Button';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { ConfirmModal } from './ConfirmModal';
import { McpTokenList } from './McpTokenList';
import { McpTokenModal } from './McpTokenModal';
import { ThemeSelect } from '../ThemeSelect/ThemeSelect';
import { ThemeMode } from '../../types/theme';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useToast } from '../Toast/ToastContext';
import { useMotion } from '../../hooks/useMotion';
import { useBigAssigneeIndicators } from '../../hooks/useBigAssigneeIndicators';
import { useAlwaysShowAddTask } from '../../hooks/useAlwaysShowAddTask';
import { useTranslation } from '../../i18n/LangContext';
import { LangSelect } from '../LangSelect/LangSelect';
import { IconOption, IconShift, IconCommand, IconSkull } from '../Icons';
import { ApiError } from '../../utils/api';
import {
  createMcpToken,
  fetchMcpTokens,
  revokeMcpToken,
  type CreatedMcpToken,
  type McpToken,
} from '../../utils/mcpTokensApi';

interface SettingsModalProps {
  open: boolean;
  theme: ThemeMode;
  markCopyOnDuplicate: boolean;
  saveTaskDraftOnClose: boolean;
  altDuplicateEnabled: boolean;
  shortcutDuplicateEnabled: boolean;
  shiftMergeEnabled: boolean;
  cmdAddEnabled: boolean;
  showEmptyCutSections: boolean;
  cmdToggleEmptyCutsEnabled: boolean;
  showSeparators: boolean;
  onThemeChange: (theme: ThemeMode) => void;
  onMarkCopyOnDuplicateChange: (value: boolean) => void;
  onSaveTaskDraftOnCloseChange: (value: boolean) => void;
  onAltDuplicateEnabledChange: (value: boolean) => void;
  onShortcutDuplicateEnabledChange: (value: boolean) => void;
  onShiftMergeEnabledChange: (value: boolean) => void;
  onCmdAddEnabledChange: (value: boolean) => void;
  onShowEmptyCutSectionsChange: (value: boolean) => void;
  onCmdToggleEmptyCutsEnabledChange: (value: boolean) => void;
  onShowSeparatorsChange: (value: boolean) => void;
  onDeleteArchive: () => void;
  onArchiveAll: () => void;
  onDeleteAllData: () => Promise<void>;
  onClose: () => void;
}

export function SettingsModal({
  open,
  theme,
  markCopyOnDuplicate,
  saveTaskDraftOnClose,
  altDuplicateEnabled,
  shortcutDuplicateEnabled,
  shiftMergeEnabled,
  cmdAddEnabled,
  showEmptyCutSections,
  cmdToggleEmptyCutsEnabled,
  showSeparators,
  onThemeChange,
  onMarkCopyOnDuplicateChange,
  onSaveTaskDraftOnCloseChange,
  onAltDuplicateEnabledChange,
  onShortcutDuplicateEnabledChange,
  onShiftMergeEnabledChange,
  onCmdAddEnabledChange,
  onShowEmptyCutSectionsChange,
  onCmdToggleEmptyCutsEnabledChange,
  onShowSeparatorsChange,
  onDeleteArchive,
  onArchiveAll,
  onDeleteAllData,
  onClose,
}: SettingsModalProps) {
  const closeRef = useRef<HTMLButtonElement>(null);
  const [isConfirmArchiveOpen, setIsConfirmArchiveOpen] = useState(false);
  const [isConfirmArchiveAllOpen, setIsConfirmArchiveAllOpen] = useState(false);
  const [isConfirmDeleteOpen, setIsConfirmDeleteOpen] = useState(false);
  // MCP-токены: список личных токенов MCP-сервера и форма создания.
  const [mcpTokens, setMcpTokens] = useState<McpToken[]>([]);
  const [mcpLoading, setMcpLoading] = useState(false);
  const [mcpListError, setMcpListError] = useState(false);
  // Секрет доступен только до закрытия диалога выпуска.
  const [mcpDialog, setMcpDialog] = useState<'form' | CreatedMcpToken | null>(null);
  const [mcpRevokeError, setMcpRevokeError] = useState(false);
  const mcpSession = useRef(0);
  const mcpListRequest = useRef(0);
  // Между мутациями (создание/отзыв) кнопки формы заблокированы.
  const [mcpBusy, setMcpBusy] = useState(false);
  const [mcpRevokeTarget, setMcpRevokeTarget] = useState<McpToken | null>(null);
  const { hotkeysEnabled, setHotkeysEnabled } = useHotkeys();
  const { motionEnabled, setMotionEnabled } = useMotion();
  const { notificationsEnabled, setNotificationsEnabled } = useToast();
  const { bigAssigneeIndicators, setBigAssigneeIndicators } = useBigAssigneeIndicators();
  const { alwaysShowAddTask, setAlwaysShowAddTask } = useAlwaysShowAddTask();
  const { t } = useTranslation();

  const loadMcpTokens = useCallback(async () => {
    const request = ++mcpListRequest.current;
    setMcpListError(false);
    try {
      const tokens = await fetchMcpTokens();
      if (request === mcpListRequest.current) setMcpTokens(tokens);
    } catch {
      if (request === mcpListRequest.current) setMcpListError(true);
    } finally {
      if (request === mcpListRequest.current) setMcpLoading(false);
    }
  }, []);

  const prevOpenRef = useRef(false);
  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setIsConfirmArchiveOpen(false);
      setIsConfirmArchiveAllOpen(false);
      setIsConfirmDeleteOpen(false);
      setMcpDialog(null);
      setMcpRevokeTarget(null);
      setMcpBusy(false);
      setMcpLoading(true);
      void loadMcpTokens();
    }
    // Секрет не переживает закрытие настроек.
    if (!open) {
      mcpSession.current++;
      mcpListRequest.current++;
      setMcpDialog(null);
      setMcpTokens([]);
      setMcpRevokeError(false);
    }
    prevOpenRef.current = open;
  }, [open, loadMcpTokens]);

  const handleMcpCreate = async (...args: Parameters<typeof createMcpToken>) => {
    if (mcpBusy) return;
    const session = mcpSession.current;
    setMcpBusy(true);
    try {
      const created = await createMcpToken(...args);
      if (session !== mcpSession.current) return;
      // Список получает только метаданные, даже если диалог закрыли до ответа.
      setMcpTokens((prev) => [
        created.token,
        ...prev.filter((token) => token.id !== created.token.id),
      ]);
      setMcpDialog((current) => current === 'form' ? created : current);
      void loadMcpTokens();
    } catch (error) {
      if (session !== mcpSession.current) return;
      throw error;
    } finally {
      if (session === mcpSession.current) setMcpBusy(false);
    }
  };

  const handleMcpRevoke = async () => {
    const target = mcpRevokeTarget;
    if (!target || mcpBusy) return;
    setMcpRevokeTarget(null);
    const session = mcpSession.current;
    mcpListRequest.current++;
    setMcpBusy(true);
    try {
      setMcpRevokeError(false);
      await revokeMcpToken(target.id);
      if (session !== mcpSession.current) return;
      setMcpTokens((prev) => prev.filter((token) => token.id !== target.id));
    } catch (error) {
      if (session !== mcpSession.current) return;
      if (error instanceof ApiError && error.status === 404) {
        setMcpTokens((prev) => prev.filter((token) => token.id !== target.id));
      } else {
        setMcpRevokeError(true);
      }
      void loadMcpTokens();
    } finally {
      if (session === mcpSession.current) setMcpBusy(false);
    }
  };

  const handleSubmit = onClose;
  const handleSaveKeepOpen = () => {};

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const formShortcuts = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  return (
    <>
      <ModalShell
        firstFieldRef={closeRef}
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
          ref={formShortcuts.ref} onKeyDown={formShortcuts.onKeyDown}
        >
          <div className="settings-floor settings-floor--selects">
            <div className="settings-row settings-row--selects">
              <LangSelect />
              <ThemeSelect value={theme} onChange={onThemeChange} />
            </div>
          </div>

          <McpTokenList
            tokens={mcpTokens}
            busy={mcpBusy}
            loading={mcpLoading}
            listError={mcpListError}
            revokeError={mcpRevokeError}
            onCreate={() => setMcpDialog('form')}
            onRevoke={setMcpRevokeTarget}
          />

          <div className="settings-floor">
            <p className="settings-caption">{t('settings.sectionDisplay')}</p>

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-big-assignees">
                {t('settings.toggleBigAssignees')}
              </label>
              <input
                id="js-checkbox-big-assignees"
                type="checkbox"
                className="settings-switch"
                name="checkbox-big-assignees"
                checked={bigAssigneeIndicators}
                onChange={(event) => setBigAssigneeIndicators(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-always-add-task">
                {t('settings.toggleAlwaysShowAddTask')}
              </label>
              <input
                id="js-checkbox-always-add-task"
                type="checkbox"
                className="settings-switch"
                name="checkbox-always-add-task"
                checked={alwaysShowAddTask}
                onChange={(event) => setAlwaysShowAddTask(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-show-separators">
                {t('settings.toggleSeparators')}
              </label>
              <input
                id="js-checkbox-show-separators"
                type="checkbox"
                className="settings-switch"
                autoComplete="off"
                name="checkbox-show-separators"
                checked={showSeparators}
                onChange={(event) => onShowSeparatorsChange(event.target.checked)}
              />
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
                checked={saveTaskDraftOnClose}
                onChange={(event) => onSaveTaskDraftOnCloseChange(event.target.checked)}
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
                checked={markCopyOnDuplicate}
                onChange={(event) => onMarkCopyOnDuplicateChange(event.target.checked)}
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
                checked={altDuplicateEnabled}
                onChange={(event) => onAltDuplicateEnabledChange(event.target.checked)}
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
                checked={shiftMergeEnabled}
                onChange={(event) => onShiftMergeEnabledChange(event.target.checked)}
              />
            </div>
          </div>

          <div className="settings-floor">
            <p className="settings-caption">{t('settings.sectionCuts')}</p>

            <div className="settings-row settings-row--dim">
              <label
                className="settings-row__label settings-row__label--with-icon"
                htmlFor="js-checkbox-cmd-add"
              >
                {t('settings.toggleCmdAdd')}
                <IconCommand className="settings-row__option-icon" />
              </label>
              <input
                id="js-checkbox-cmd-add"
                type="checkbox"
                className="settings-switch"
                name="checkbox-cmd-add"
                checked={cmdAddEnabled}
                onChange={(event) => onCmdAddEnabledChange(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row settings-row--dim">
              <label
                className="settings-row__label settings-row__label--with-icon"
                htmlFor="js-checkbox-shortcut-duplicate"
              >
                {t('settings.toggleShortcuts')}
                <IconOption className="settings-row__option-icon" />
                <IconShift className="settings-row__option-icon" />
              </label>
              <input
                id="js-checkbox-shortcut-duplicate"
                type="checkbox"
                className="settings-switch"
                name="checkbox-shortcut-duplicate"
                checked={shortcutDuplicateEnabled}
                onChange={(event) => onShortcutDuplicateEnabledChange(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <label className="settings-row__label" htmlFor="js-checkbox-show-empty-cuts">
                {t('settings.toggleEmptyCuts')}
              </label>
              <input
                id="js-checkbox-show-empty-cuts"
                type="checkbox"
                className="settings-switch"
                name="checkbox-show-empty-cuts"
                checked={showEmptyCutSections}
                onChange={(event) => onShowEmptyCutSectionsChange(event.target.checked)}
              />
            </div>

            <div className="settings-divider" />

            <div className="settings-row">
              <label className="settings-row__label settings-row__label--with-icon" htmlFor="js-checkbox-cmd-toggle-empty-cuts">
                {t('settings.toggleCmdEmptyCuts')}
                <IconCommand className="settings-row__option-icon" role="img" aria-label="Command" />
              </label>
              <input
                id="js-checkbox-cmd-toggle-empty-cuts"
                type="checkbox"
                className="settings-switch"
                autoComplete="off"
                name="checkbox-cmd-toggle-empty-cuts"
                checked={cmdToggleEmptyCutsEnabled}
                onChange={(event) => onCmdToggleEmptyCutsEnabledChange(event.target.checked)}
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
                checked={notificationsEnabled}
                onChange={(event) => setNotificationsEnabled(event.target.checked)}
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
                checked={hotkeysEnabled}
                onChange={(event) => setHotkeysEnabled(event.target.checked)}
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
                checked={motionEnabled}
                onChange={(event) => setMotionEnabled(event.target.checked)}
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
            <Button ref={closeRef} type="button" onClick={onClose} showShortcut shortcut={['esc']}>
              {t('common.close')}
            </Button>
          </ModalFooter>
        </form>
      </ModalShell>

      <McpTokenModal
        open={open && mcpDialog !== null}
        issued={open && mcpDialog !== 'form' ? mcpDialog : null}
        busy={mcpBusy}
        onIssue={handleMcpCreate}
        onClose={() => setMcpDialog(null)}
      />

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

      <ConfirmModal
        open={open && mcpRevokeTarget !== null}
        title={t('settings.mcpTokenRevokeTitle')}
        text={t('settings.mcpTokenRevokeText', { name: mcpRevokeTarget?.name ?? '' })}
        confirmLabel={t('settings.mcpTokenRevoke')}
        onConfirm={() => void handleMcpRevoke()}
        onCancel={() => setMcpRevokeTarget(null)}
      />
    </>
  );
}
