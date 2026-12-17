import { McpTokenStore } from '../../utils/mcpTokenStore';
import { useEffect, useMemo, useRef, useState } from 'react';
import type { SegmentActivation } from '../../components/SegmentedControl/SegmentedControl';
import { Header } from '../../components/Header/Header';
import { useUiColor } from '../../hooks/useUiColor';
import { useAvatarEmotion } from '../../hooks/useAvatarEmotion';
import { useSessionExpiry } from '../../hooks/useSessionExpiry';
import { activatePopupOwner } from '../../hooks/popupRegistry';
import { useTranslation } from '../../i18n/LangContext';
import { useToast } from '../../components/Toast/ToastContext';
import { taskCommands } from '../../domain/board/taskCommands';
import { boardCommands, trackCommands } from '../../domain/board/trackCommands';
import { tagCommands } from '../../domain/board/tagCommands';
import { typeCommands } from '../../domain/board/typeCommands';
import { assigneeCommands } from '../../domain/board/assigneeCommands';
import { matchesCut } from '../../domain/cuts/membership';
import * as selectionCommands from '../../domain/board/selectionCommands';
import type { ScopeInsert } from '../../domain/board/selectionCommands';
import { SELECTION_BACKLOG_KEY, SELECTION_SCOPE_KEY } from '../../domain/cuts/keys';
import type { TaskPosition } from '../../domain/board/types';
import { CUT_NONE_KEY } from '../../utils/taskCuts';
import type { ITask } from '../../types/task';
import type { ThemeMode } from '../../types/theme';
import { useBoard } from './model/useBoard';
import { useBoardPreferences } from './model/useBoardPreferences';
import { useBoardQuery } from './model/useBoardQuery';
import { useBoardView } from './model/useBoardView';
import { useBoardTransfer } from './model/useBoardTransfer';
import { useBoardClipboard } from './model/useBoardClipboard';
import { useBoardDialogs, type BoardDialogsApi } from './model/useBoardDialogs';
import { useTaskRoute } from './model/useTaskRoute';
import { useTaskFocus } from './model/useTaskFocus';
import { useBoardDrag } from './model/useBoardDrag';
import { useBoardShortcuts } from './model/useBoardShortcuts';
import { useScopePlanning } from './model/useScopePlanning';
import { ScopeBubble } from '../../components/Scope/ScopeBubble';
import { ScopeDrawer } from '../../components/Scope/ScopeDrawer';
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
  /** Истёкшая сессия (401 из API) — сброс сессии, App показывает экран входа. */
  expireSession: () => void;
}
const modalPopupOwner = () => {};

export function TaskManager({ userName, onLogout, onUpdateUser, onDeleteAllData, theme, onThemeChange, expireSession }: TaskManagerProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  // Истёкшая сессия → экран входа с тостом; подписка живёт здесь, потому
  // что TaskManager монтируется только в signedIn-состоянии.
  useSessionExpiry(expireSession);
  const mcpStore = useMemo(() => new McpTokenStore(userName), [userName]);
  useEffect(mcpStore.mount, [mcpStore]);
  const board = useBoard();
  // Просмотр и настройки — вид доски, раздельно на каждую доску (dk_board_view).
  const preferences = useBoardPreferences(board.activeBoardId);
  const prefs = preferences.values;
  const { searchValue, setSearchValue, status, setStatus } = useBoardQuery(board.activeBoardId);
  const searchInputRef = useRef<HTMLInputElement>(null);
  // Состав активной выборки: вкладка «Задачи» показывает только задачи
  // выборки, «План» — всю доску (эталон ноябрьской сборки).
  // Активная выборка и её скоуп (эталон ноябрьской сборки): «План» — вся
  // доска с «пузырём» и панелью скоупа, «Задачи» — только состав выборки.
  const selection = board.activeSelectionId
    ? board.state.selections.find((item) => item.id === board.activeSelectionId) ?? null
    : null;
  // Удалённая выборка не должна «висеть» активной.
  useEffect(() => {
    if (board.activeSelectionId && !selection) board.setActiveSelectionId('');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [board.activeSelectionId, selection]);
  const scopeMode = !!selection && prefs.selectionTab === 'scope';
  const removeMode = !!selection && prefs.selectionTab === 'tasks';
  const [drawerOpen, setDrawerOpen] = useState(false);
  // Уход панели влево после «Готово» и её скрытие до следующего входа.
  const [planningExit, setPlanningExit] = useState(false);
  const [drawerSuppressed, setDrawerSuppressed] = useState(false);
  const scopeIds = selection && prefs.selectionTab === 'tasks'
    ? new Set(selection.taskIds)
    : null;
  const view = useBoardView(board.state, { ...prefs, showEmptyCutSections: preferences.showEmptyCutSections }, searchValue, status, scopeIds);
  // Состав скоупа — в порядке списка выборки, через фильтры доски (поиск,
  // статус, «Скрыть выполненные»).
  const scopeTasks = (selection?.taskIds ?? [])
    .map((taskId) => view.filteredTasks.find((task) => task.id === taskId))
    .filter((task): task is ITask => !!task);

  const [acceptTick, setAcceptTick] = useState(0);
  const [removeTick, setRemoveTick] = useState(0);
  const [wobbleTick, setWobbleTick] = useState(0);
  const bumpAccept = () => { setAcceptTick((tick) => tick + 1); setWobbleTick((tick) => tick + 1); };
  const bumpRemove = () => { setRemoveTick((tick) => tick + 1); setWobbleTick((tick) => tick + 1); };

  // Скоуп-операции: дроп задач в зоны скоупа и пункты меню.
  const handleScopeDrop = (task: ITask, source: string | null, target: string, position?: TaskPosition) => {
    const id = board.activeSelectionId;
    if (!id) return;
    if (target === SELECTION_SCOPE_KEY && source !== SELECTION_SCOPE_KEY) {
      if (board.execute(selectionCommands.addToScope(id, task.id, position), 'moveToScope')) bumpAccept();
      return;
    }
    if (target === SELECTION_BACKLOG_KEY && source === SELECTION_SCOPE_KEY) {
      if (board.execute(selectionCommands.removeFromScope(id, task.id), 'moveFromScope')) bumpRemove();
      return;
    }
    if (target === SELECTION_SCOPE_KEY && source === SELECTION_SCOPE_KEY) {
      board.execute(selectionCommands.moveInScope(id, task.id, position), 'sortScope');
    }
  };
  const addTasksToScope = (taskIds: string[]) => {
    const id = board.activeSelectionId;
    if (!id || taskIds.length === 0) return;
    const inScope = new Set(board.read().selections.find((item) => item.id === id)?.taskIds ?? []);
    const added = [...new Set(taskIds)].filter((taskId) => !inScope.has(taskId));
    if (added.length && board.execute(selectionCommands.addToScope(id, added), 'moveToScope')) bumpAccept();
  };
  const removeTasksFromScope = (taskIds: string[]): boolean => {
    const id = board.activeSelectionId;
    if (!id || taskIds.length === 0) return false;
    const inScope = new Set(board.read().selections.find((item) => item.id === id)?.taskIds ?? []);
    const removing = [...new Set(taskIds)].filter((taskId) => inScope.has(taskId));
    if (removing.length === 0) return false;
    if (!board.execute(selectionCommands.removeFromScope(id, removing), 'moveFromScope')) return false;
    bumpRemove();
    return true;
  };
  const handleBubbleDrop = (task: ITask) => {
    const current = board.read().selections.find((item) => item.id === board.activeSelectionId);
    if (current && !current.taskIds.includes(task.id)) bumpAccept();
  };

  const planning = useScopePlanning({
    scopeTaskIds: scopeTasks.map((task) => task.id),
    tasks: board.state.tasks,
    onAssignBoard: (taskId, assigneeId) => board.execute(selectionCommands.assignTaskTo(taskId, assigneeId), 'assignTask'),
    onRemoveBoard: (taskId) => removeTasksFromScope([taskId]),
    onUndoBoard: board.undo,
    onRedoBoard: board.redo,
  });

  // Скоуп-режим держит панель и сессию: выход из выборки закрывает всё,
  // «Готово» уводит панель влево, переключает на «Задачи» и прячет её.
  useEffect(() => {
    if (!scopeMode) {
      setDrawerOpen(false);
      planning.exit();
    }
  }, [scopeMode, planning.exit]);
  useEffect(() => {
    if (scopeMode) {
      setPlanningExit(false);
      setDrawerSuppressed(false);
    }
  }, [scopeMode]);
  const onPlanningDone = () => {
    setPlanningExit(true);
    setDrawerOpen(false);
    planning.exit();
    preferences.set('selectionTab', 'tasks');
    window.setTimeout(() => {
      setPlanningExit(false);
      setDrawerSuppressed(true);
    }, 450);
  };

  // «Пузырь» живёт дольше закрытия выборки — короткий отъезд вместо обрыва.
  const [bubbleMounted, setBubbleMounted] = useState(!!selection);
  useEffect(() => {
    if (selection) {
      setBubbleMounted(true);
      return;
    }
    const timer = window.setTimeout(() => setBubbleMounted(false), 650);
    return () => window.clearTimeout(timer);
  }, [selection]);

  // Режим «Задачи» выборки: новые задачи (создание в модалке, дубль,
  // вставка из буфера) сразу входят в скоуп выборки — одной undo-точкой
  // вместе с самой операцией. В «Плане» состав правится явно.
  const scopeInsert: ScopeInsert | undefined = selection && prefs.selectionTab === 'tasks'
    ? (update, ids) => selectionCommands.insertIntoScope(update, selection.id, ids)
    : undefined;

  // Deep links: адрес задачи и вид выборки (режим «Задачи» добавляет слаг
  // выборки) держат модалку и наоборот. Роутеру нужен доступ к диалогам, а
  // диалогам — колбэки роутера: связка через ref (присваивается сразу после
  // создания диалогов в этом же рендере).
  const dialogsRef = useRef<BoardDialogsApi | null>(null);
  const route = useTaskRoute(board, dialogsRef, {
    tab: prefs.selectionTab,
    // deep link ведёт в «Задачи» выборки: активировать её и показать этот вид.
    showSelectionTasks: (id) => {
      board.setActiveSelectionId(id);
      preferences.set('selectionTab', 'tasks');
    },
    // deep link доски без выборки показывает «Вся доска».
    showWholeBoard: () => board.setActiveSelectionId(''),
  });
  const dialogs = useBoardDialogs(board, prefs.saveTaskDraftOnClose,
    // Создание выборки открывает её «План»; правка по «Сохранить» сразу
    // переключает на эту выборку (эталон).
    () => preferences.set('selectionTab', 'scope'),
    (id) => board.setActiveSelectionId(id), scopeInsert,
    { onEditTaskOpened: route.onEditTaskOpened, onEditTaskClosed: route.onEditTaskClosed });
  dialogsRef.current = dialogs;
  const focus = useTaskFocus();
  const drag = useBoardDrag(board, view, prefs, focus.close, {
    onMove: handleScopeDrop,
    onBubbleDrop: handleBubbleDrop,
  }, scopeInsert);
  const clipboard = useBoardClipboard(board, scopeInsert);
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

  // Драг задачи, которая уже в скоупе, над самим пузырём: бросок сюда
  // невозможен — курсор меняется на not-allowed (перебивает grabbing).
  const scopeSkipCursor = !!drag.taskDrag.drag && !!selection
    && selection.taskIds.includes(drag.taskDrag.drag.task.id)
    && drag.taskDrag.targetIsScopeBubble;
  useEffect(() => {
    document.body.classList.toggle('is-scope-skip', scopeSkipCursor);
    return () => { document.body.classList.remove('is-scope-skip'); };
  }, [scopeSkipCursor]);

  useBoardShortcuts({ blocked: dialogs.isOpen || focus.state !== null || !!drag.taskDrag.drag || !!drag.trackDrag.drag || !!drag.tagDrag.drag || !!drag.typeDrag.drag || !!drag.assigneeDrag.drag,
    planning: planning.open,
    searchRef: searchInputRef, cut: view.cut, hideCompleted: prefs.hideCompleted,
    onCut: selectCut, onHideCompleted: (next) => preferences.set('hideCompleted', next),
    onNewTask: () => dialogs.openTask(), onNewTrack: dialogs.openTrack, onNewTag: dialogs.openTag,
    onNewType: dialogs.openType,
    // В планировании Ctrl+Z ходит по шагам сессии; шаг с правкой доски
    // сквозь сессию зовёт историю доски («queue» — тоста нет).
    onUndo: () => {
      const planned = planning.open ? planning.undo() : null;
      if (planned === 'queue') return;
      const operation = planned ?? board.undo();
      if (operation) showToast(t(`undo.${operation}` as Parameters<typeof t>[0]), { kind: 'undo' });
    },
    onRedo: () => {
      const planned = planning.open ? planning.redo() : null;
      if (planned === 'queue') return;
      const operation = planned ?? board.redo();
      if (operation) showToast(t(`redo.${operation}` as Parameters<typeof t>[0]), { kind: 'redo' });
    },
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
    <Header board={board} selectionTab={prefs.selectionTab} userName={userName} avatarEmotion={avatarEmotion} searchValue={searchValue} status={status}
      cut={view.cut} hideCompleted={prefs.hideCompleted}
      // Панели разрезов и выборок появляются вместе — по первой задаче, а не
      // по первому треку: пустая доска (без задач) не показывает ни одну из них.
      cutPanelEmpty={!board.state.tasks.some((task) => !task.archived)}
      selectionPanelEmpty={!board.state.tasks.some((task) => !task.archived)}
      onSearchChange={setSearchValue} onStatusChange={setStatus}
      onCutChange={selectCut} onHideCompletedChange={(next) => preferences.set('hideCompleted', next)}
      onSelectionTabChange={(tab) => preferences.set('selectionTab', tab)}
      onCreateBoard={dialogs.openCreateBoard} onEditBoard={dialogs.openEditBoard}
      onCreateSelection={dialogs.openCreateSelection} onEditSelection={dialogs.openEditSelection}
      onPrepareSettings={mcpStore.prefetch}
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
      scopeMode={scopeMode} scopeRemoveMode={removeMode}
      onAddTasksToScope={addTasksToScope} onRemoveTasksFromScope={removeTasksFromScope}
      onMoveColumnTasks={(cut, source, target) => {
        if (board.execute(taskCommands.moveColumn(cut, source, target), 'moveColumnTasks')) {
          showToast(t('toast.tasksMoved', { name: target.title }), { kind: 'moved' });
        }
      }} />
    <BoardDialogs dialogs={dialogs} settings={{ mcpStore, theme, ...prefs, onThemeChange,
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
    {bubbleMounted && (
      <>
        <ScopeBubble
          mode={drag.taskDrag.drag && selection?.taskIds.includes(drag.taskDrag.drag.task.id)
            ? 'drop-skip'
            : drag.taskDrag.drag ? 'drop-new' : 'idle'}
          taskCount={scopeTasks.length}
          acceptTick={acceptTick} removeTick={removeTick} wobbleTick={wobbleTick}
          pointerRef={drag.taskDrag.pointerRef}
          dragging={!!drag.taskDrag.drag}
          onOpen={() => setDrawerOpen((open) => !open)}
          visible={scopeMode}
          instantExit={planningExit}
        />
        {!drawerSuppressed && (
          <ScopeDrawer
            open={scopeMode && drawerOpen}
            planning={planning.open || planningExit}
            exitLeft={planningExit}
            tasks={scopeTasks}
            tags={board.state.tags} types={board.state.types} tracks={board.state.tracks} assignees={board.state.assignees}
            emptyMessage={t('scope.drawerEmpty')}
            draggingTaskId={drag.taskDrag.drag?.task.id ?? null}
            taskDropTarget={drag.taskDrag.drag && drag.taskDrag.targetSectionId === SELECTION_SCOPE_KEY ? drag.taskDrag.dropTarget : null}
            onEdit={(task) => { if (!drag.taskDrag.wasDragging()) dialogs.editTask(task); }}
            onCardPointerDown={(event, task) => {
              drag.taskDrag.startDrag(event, task, event.currentTarget, { sectionKey: SELECTION_SCOPE_KEY, inverted: true });
            }}
            onClose={() => setDrawerOpen(false)}
            onEnterPlanning={planning.enter}
            onExitPlanning={planning.exit}
            planQueue={planning.queue}
            onPlanAssign={(task, assigneeId) => planning.assign(task.id, assigneeId)}
            onPlanManual={(task) => planning.markManual(task.id)}
            onPlanSkip={(task) => planning.skip(task.id)}
            onPlanRemove={(task) => planning.removeFromScope(task.id)}
            onPlanPassRoundEnd={planning.passRoundEnd}
            onPlanDone={onPlanningDone}
          />
        )}
      </>
    )}
    <BoardDragLayer state={board.state} view={view} dragApi={drag} />
    <TaskFocusLayer state={board.state} focus={focus.state} cut={view.cut} drag={drag} onToggleStatus={toggleStatus}
      menu={{ canPaste: clipboard.canPaste, withClipboard: view.cut !== 'type', onClose: focus.close,
        onEdit: withFocus((task) => dialogs.editTask(task, true)), onCopy: withFocus(clipboard.copyTask),
        scopeAction: selection ? {
          inScope: !!(focus.state && selection.taskIds.includes(focus.state.taskId)),
          onSelect: withFocus((task) => {
            if (selection.taskIds.includes(task.id)) removeTasksFromScope([task.id]);
            else addTasksToScope([task.id]);
          }),
        } : undefined,
        onCut: withFocus(clipboard.cutTask), onPaste: withFocus(clipboard.pasteTask), onDuplicate: withFocus(drag.duplicateTask),
        onExport: withFocus((task) => transfer.exportTask(task)),
        onArchive: withFocus((task) => {
          if (board.execute(taskCommands.archive(task.id), 'archiveTask')) { clipboard.remove(task.id); showToast(t('toast.taskArchived', { name: task.title }), { kind: 'archived' }); }
        }),
      }} />
  </>;
}
