import { useEffect, useRef, useState } from 'react';
import type { SegmentActivation } from '../../components/SegmentedControl/SegmentedControl';
import { Header } from '../../components/Header/Header';
import { useUiColor } from '../../hooks/useUiColor';
import { useAvatarEmotion } from '../../hooks/useAvatarEmotion';
import { activatePopupOwner } from '../../hooks/popupRegistry';
import { useTranslation } from '../../i18n/LangContext';
import { useToast } from '../../components/Toast/ToastContext';
import { taskCommands } from '../../domain/board/taskCommands';
import { boardCommands, trackCommands } from '../../domain/board/trackCommands';
import { tagCommands } from '../../domain/board/tagCommands';
import { typeCommands } from '../../domain/board/typeCommands';
import { assigneeCommands } from '../../domain/board/assigneeCommands';
import { matchesCut } from '../../domain/cuts/membership';
import { CUT_NONE_KEY } from '../../utils/taskCuts';
import type { ITask, TaskStatus } from '../../types/task';
import type { ThemeMode } from '../../types/theme';
import { useBoard } from './model/useBoard';
import { useBoardPreferences } from './model/useBoardPreferences';
import { useBoardView } from './model/useBoardView';
import { useBoardTransfer } from './model/useBoardTransfer';
import { useBoardClipboard } from './model/useBoardClipboard';
import { useBoardDialogs } from './model/useBoardDialogs';
import { useTaskFocus } from './model/useTaskFocus';
import { useBoardDrag } from './model/useBoardDrag';
import { useBoardShortcuts } from './model/useBoardShortcuts';
import { BoardColumns } from './ui/BoardColumns';
import { BoardDialogs } from './ui/BoardDialogs';
import { BoardDragLayer } from './ui/BoardDragLayer';
import { TaskFocusLayer } from './ui/TaskFocusLayer';

interface TaskManagerProps {
  userName: string;
  onLogout: () => Promise<void>;
  onUpdateUser: (name: string, code?: string) => Promise<void>;
  onDeleteAllData: () => Promise<void>;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
}
const modalPopupOwner = () => {};

export function TaskManager({ userName, onLogout, onUpdateUser, onDeleteAllData, theme, onThemeChange }: TaskManagerProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const board = useBoard();
  const preferences = useBoardPreferences();
  const prefs = preferences.values;
  const [searchValue, setSearchValue] = useState('');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const view = useBoardView(board.state, { ...prefs, showEmptyCutSections: preferences.showEmptyCutSections }, searchValue, status);
  const dialogs = useBoardDialogs(board, prefs.saveTaskDraftOnClose);
  const focus = useTaskFocus();
  const drag = useBoardDrag(board, view, prefs, focus.close);
  const clipboard = useBoardClipboard(board);
  const transfer = useBoardTransfer(board);
  const { uiColor, setUiColor } = useUiColor();
  const { avatarEmotion, setAvatarEmotion } = useAvatarEmotion();

  useEffect(() => {
    if (board.storageError) showToast(t('toast.somethingWentWrong'), { kind: 'error', detail: t('toast.changesMayBeLost') });
  }, [board.storageError, showToast, t]);
  useEffect(() => {
    if (dialogs.isOpen) activatePopupOwner(modalPopupOwner);
  }, [dialogs.isOpen]);
  // Редактор описания задачи — тяжёлый ленивый чанк. Если грузить его только
  // при открытии модалки, поле описания появляется лишь после загрузки чанка,
  // то есть посреди транзишина открытия. Прогреваем чанк заранее: к моменту
  // первого открытия модалки он уже в кэше, и lazy-импорт резолвится сразу,
  // а поле описания видно с самого начала открытия.
  useEffect(() => {
    let stale = false;
    import('../../components/MarkdownEditor/MarkdownEditor').then((module) => {
      if (!stale) module.MarkdownEditor;
    }).catch(() => {});
    return () => { stale = true; };
  }, []);

  const selectCut = (cut: typeof prefs.cut, activation?: SegmentActivation) => {
    focus.close();
    activatePopupOwner(modalPopupOwner);
    preferences.selectCut(cut, activation?.metaKey);
  };

  useBoardShortcuts({ blocked: dialogs.isOpen || focus.state !== null || !!drag.taskDrag.drag || !!drag.trackDrag.drag || !!drag.tagDrag.drag || !!drag.typeDrag.drag || !!drag.assigneeDrag.drag,
    searchRef: searchInputRef, cut: view.cut, hideCompleted: prefs.hideCompleted,
    onCut: selectCut, onHideCompleted: (next) => preferences.set('hideCompleted', next),
    onNewTask: () => dialogs.openTask(), onNewTrack: dialogs.openTrack, onNewTag: dialogs.openTag,
    onNewType: dialogs.openType,
    onUndo: () => { const operation = board.undo(); if (operation) showToast(t(`undo.${operation}`), { kind: 'undo' }); },
    onRedo: () => { const operation = board.redo(); if (operation) showToast(t(`redo.${operation}`), { kind: 'redo' }); },
  });

  const withFocus = (action: (task: ITask) => void) => () => {
    const task = board.read().tasks.find((item) => item.id === focus.state?.taskId && !item.archived);
    if (task) action(task);
  };
  const toggleStatus = (id: string) => { board.execute(taskCommands.toggle(id), 'toggleStatus'); };

  // Доска грузится с сервера: до резолва показываем тот же плейсхолдер,
  // что у ленивого чанка в App, — колонки не мелькают пустыми.
  if (board.loading) {
    return <div role="status" aria-busy="true" />;
  }

  return <>
    <Header userName={userName} avatarEmotion={avatarEmotion} searchValue={searchValue} status={status}
      cut={view.cut} hideCompleted={prefs.hideCompleted} cutPanelEmpty={!view.contentTracks.length}
      onSearchChange={setSearchValue} onStatusChange={setStatus}
      onCutChange={selectCut} onHideCompletedChange={(next) => preferences.set('hideCompleted', next)}
      onOpenSettings={() => dialogs.setUtility('settings')} onOpenSubscription={() => dialogs.setUtility('account')}
      onOpenHotkeys={() => dialogs.setUtility('hotkeys')} onOpenHelp={() => dialogs.setUtility('help')}
      onLogout={onLogout} onImportBoard={transfer.importBoard} onExportBoard={transfer.exportBoard} searchInputRef={searchInputRef} />
    {!!board.storageError && <div className="board-storage-warning" role="alert">{t('toast.storageError')}</div>}
    <BoardColumns view={view} drag={drag} dialogs={dialogs} clipboard={clipboard} onToggleStatus={toggleStatus}
      onContextMenu={focus.open}
      onSortTrack={(id, sort) => { board.execute(taskCommands.sortTrack(id, sort), 'sortTasks'); }}
      onSortSection={(key, sort) => { board.execute(taskCommands.sortSection(view.cut, key, sort), 'sortTasks'); }}
      onArchiveTrack={(id) => { if (board.execute(trackCommands.archive(id), 'archiveTrack')) showToast(t('toast.trackArchived', { name: board.read().tracks.find((track) => track.id === id)?.name ?? '' }), { kind: 'archived' }); }}
      onArchiveTasks={(id) => { if (board.execute(taskCommands.archiveTrack(id), 'archiveTasks')) showToast(t('toast.tasksArchived'), { kind: 'archived' }); }}
      onArchiveTag={(name) => { if (board.execute(tagCommands.archive(name), 'archiveTag')) showToast(t('toast.tagArchived', { name }), { kind: 'archived' }); }}
      onArchiveTagTasks={(name) => { if (board.execute(tagCommands.archiveTasks(name), 'archiveTagTasks')) showToast(t('toast.tasksArchived'), { kind: 'archived' }); }}
      onStripTagTasks={(name) => { if (board.execute(tagCommands.strip(name), 'stripTag')) showToast(t('toast.tagStripped', { name }), { kind: 'stripped' }); }}
      onArchiveType={(name) => { if (board.execute(typeCommands.archive(name), 'archiveType')) showToast(t('toast.typeArchived', { name }), { kind: 'archived' }); }}
      onArchiveTypeTasks={(name) => { if (board.execute(typeCommands.archiveTasks(name), 'archiveTypeTasks')) showToast(t('toast.tasksArchived'), { kind: 'archived' }); }}
      onStripTypeTasks={(name) => { if (board.execute(typeCommands.strip(name), 'stripType')) showToast(t('toast.typeStripped', { name }), { kind: 'stripped' }); }}
      onArchiveAssignee={(id) => { if (board.execute(assigneeCommands.archive(id), 'archiveAssignee')) showToast(t('toast.assigneeArchived'), { kind: 'archived' }); }}
      onArchiveAssigneeTasks={(id) => { if (board.execute(assigneeCommands.archiveTasks(id), 'archiveAssigneeTasks')) showToast(t('toast.tasksArchived'), { kind: 'archived' }); }}
      onArchiveNoneTasks={(cut) => {
        if (board.execute(taskCommands.archiveWhere((task) => matchesCut(task, cut, CUT_NONE_KEY)), 'archiveNoneTasks')) {
          showToast(t('toast.tasksArchived'), { kind: 'archived' });
        }
      }}
      onStripAssigneeTasks={(id) => { if (board.execute(assigneeCommands.strip(id), 'stripAssignee')) showToast(t('toast.assigneeStripped'), { kind: 'stripped' }); }}
      onExportColumn={transfer.exportColumn}
      onExportNone={transfer.exportNone}
      onMoveColumnTasks={(cut, source, target) => {
        if (board.execute(taskCommands.moveColumn(cut, source, target), 'moveColumnTasks')) {
          showToast(t('toast.tasksMoved', { name: target.title }), { kind: 'moved' });
        }
      }} />
    <BoardDialogs dialogs={dialogs} settings={{ theme, ...prefs, onThemeChange,
      onMarkCopyOnDuplicateChange: (next) => preferences.set('markCopyOnDuplicate', next),
      onSaveTaskDraftOnCloseChange: (next) => preferences.set('saveTaskDraftOnClose', next),
      onAltDuplicateEnabledChange: (next) => preferences.set('altDuplicateEnabled', next),
      onShortcutDuplicateEnabledChange: (next) => preferences.set('shortcutDuplicateEnabled', next),
      onShiftMergeEnabledChange: (next) => preferences.set('shiftMergeEnabled', next),
      onCmdAddEnabledChange: (next) => preferences.set('cmdAddEnabled', next),
      onCmdToggleEmptyCutsEnabledChange: (next) => preferences.set('cmdToggleEmptyCutsEnabled', next),
      onShowEmptyCutSectionsChange: (next) => preferences.set('showEmptyCutSections', next),
      onShowSeparatorsChange: (next) => preferences.set('showSeparators', next),
      onDeleteArchive: () => { if (board.execute(boardCommands.deleteArchive(), 'deleteArchive')) showToast(t('toast.archiveDeleted'), { kind: 'info' }); },
      onArchiveAll: () => { if (board.execute(boardCommands.archiveAll(), 'archiveAll')) showToast(t('toast.archiveAll'), { kind: 'archived' }); },
      onDeleteAllData,
    }} account={{ userName, uiColor, avatarEmotion, onUiColorChange: setUiColor,
      onAvatarEmotionChange: setAvatarEmotion, onSave: onUpdateUser }} />
    <BoardDragLayer state={board.state} view={view} dragApi={drag} />
    <TaskFocusLayer state={board.state} focus={focus.state} cut={view.cut} drag={drag} onToggleStatus={toggleStatus}
      menu={{ canPaste: clipboard.canPaste, withClipboard: view.cut !== 'type', onClose: focus.close,
        onEdit: withFocus((task) => dialogs.editTask(task, true)), onCopy: withFocus(clipboard.copyTask),
        onCut: withFocus(clipboard.cutTask), onPaste: withFocus(clipboard.pasteTask), onDuplicate: withFocus(drag.duplicateTask),
        onExport: withFocus((task) => transfer.exportTask(task)),
        onArchive: withFocus((task) => {
          if (board.execute(taskCommands.archive(task.id), 'archiveTask')) { clipboard.remove(task.id); showToast(t('toast.taskArchived', { name: task.title }), { kind: 'archived' }); }
        }),
      }} />
  </>;
}
