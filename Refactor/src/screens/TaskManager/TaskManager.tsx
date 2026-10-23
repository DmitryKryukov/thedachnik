import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { createPortal } from 'react-dom';
import { Header } from '../../components/Header/Header';
import { Track } from '../../components/Track/Track';
import { TaskCard } from '../../components/TaskList/TaskCard';
import { TaskModal } from '../../components/Modals/TaskModal';
import { SettingsModal } from '../../components/Modals/SettingsModal';
import { AccountModal } from '../../components/Modals/AccountModal';
import { HotkeysModal } from '../../components/Modals/HotkeysModal';
import { HelpModal } from '../../components/Modals/HelpModal';
import { TrackModal } from '../../components/Modals/TrackModal';
import { TrackEditModal } from '../../components/Modals/TrackEditModal';
import { IconTrackAdd } from '../../components/Icons';
import { applyMove, isSameTaskOrder, useTasks } from '../../hooks/useTasks';
import { useTracks } from '../../hooks/useTracks';
import { syncMergeGhost, useTaskDrag } from '../../hooks/useTaskDrag';
import { useTrackDrag } from '../../hooks/useTrackDrag';
import { useUndo } from '../../hooks/useUndo';
import { useGrabScroll } from '../../hooks/useGrabScroll';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useUiColor } from '../../hooks/useUiColor';
import { useAvatarEmotion } from '../../hooks/useAvatarEmotion';
import { useTranslation } from '../../i18n/LangContext';
import { useToast } from '../../components/Toast/ToastContext';
import {
  ASSIGNEES,
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_TYPE,
  ITask,
  TaskDraft,
  TaskStatus,
} from '../../types/task';
import { ITrack, TrackColor, TrackIcon, TrackSort } from '../../types/track';
import { ThemeMode } from '../../types/theme';
import {
  loadAltDuplicateEnabled,
  loadMarkCopyOnDuplicate,
  loadSaveTaskDraftOnClose,
  loadShiftMergeEnabled,
  saveAltDuplicateEnabled,
  saveMarkCopyOnDuplicate,
  saveSaveTaskDraftOnClose,
  saveShiftMergeEnabled,
} from '../../utils/settingsStorage';
import { downloadBoard, isFileSystemAccessSupported, readBoardFile, saveBoardWithFilePicker, serializeBoard } from '../../utils/boardStorage';
import { mergeTagLists } from '../../utils/tags';
import { matchesSearchQuery } from '../../utils/taskSearch';
import { TaskContextMenu } from '../../components/TaskList/TaskContextMenu';

interface TaskManagerProps {
  userName: string;
  onLogout: () => void;
  onUpdateUser: (name: string, password?: string) => void;
  onDeleteAllData: () => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
}

export function TaskManager({
  userName,
  onLogout,
  onUpdateUser,
  onDeleteAllData,
  theme,
  onThemeChange,
}: TaskManagerProps) {
  const { t } = useTranslation();
  const {
    tracks,
    createTrack,
    renameTrack,
    insertTrack,
    archiveTrack,
    archiveAllTracks,
    moveTrack,
    insertTrackForDuplicate,
    restoreTracks,
    deleteTracksWhere,
  } = useTracks();
  const {
    tasks,
    createTask,
    updateTask,
    archiveTask,
    archiveAllTasks,
    addTasks,
    archiveTasksFromTrack,
    sortTasksInTrack,
    toggleTaskStatus,
    moveTask,
    restoreTasks,
    deleteTasksWhere,
    insertTask,
    insertTaskAfter,
  } = useTasks(tracks);
  const { capture, undo, redo } = useUndo();
  const { showToast } = useToast();
  const { hotkeysEnabled } = useHotkeys();
  const { uiColor, setUiColor } = useUiColor();
  const { avatarEmotion, setAvatarEmotion } = useAvatarEmotion();

  const undoStateRef = useRef({ tasks, tracks });
  undoStateRef.current = { tasks, tracks };

  const captureUndo = (label: string) => {
    capture(
      {
        tasks: undoStateRef.current.tasks,
        tracks: undoStateRef.current.tracks,
      },
      label,
    );
  };

  const handleExportBoard = () => {
    const content = serializeBoard(
      undoStateRef.current.tracks.filter((track) => !track.archived),
      undoStateRef.current.tasks.filter((task) => !task.archived),
    );
    downloadBoard('Thedachnik', content);
  };

  const RESERVE_TRACK_NAME = 'Резерв';
  const RESERVE_EXPORT_FILENAME = 'Rezerv';

  const handleExportReserve = useCallback(async () => {
    const reserveTrack = undoStateRef.current.tracks.find(
      (track) => !track.archived && track.name === RESERVE_TRACK_NAME,
    );
    if (!reserveTrack) {
      showToast(t('toast.reserveNotFound'));
      return;
    }
    const reserveTasks = undoStateRef.current.tasks.filter(
      (task) => !task.archived && task.trackId === reserveTrack.id,
    );
    const content = serializeBoard([reserveTrack], reserveTasks);

    if (!isFileSystemAccessSupported()) {
      downloadBoard(RESERVE_EXPORT_FILENAME, content);
      showToast(t('toast.downloadHint'));
      return;
    }
    try {
      const saved = await saveBoardWithFilePicker(RESERVE_EXPORT_FILENAME, content);
      if (saved) {
        showToast(t('toast.reserveExported'));
      }
    } catch (error) {
      console.error('Ошибка экспорта трека «Резерв»:', error);
      showToast(t('toast.reserveExportError'));
    }
  }, [showToast]);

  const handleImportBoard = (file: File) => {
    void readBoardFile(file).then((board) => {
      if (!board) {
        showToast(t('toast.importError'));
        return;
      }
      const importedTracks = board.tracks.filter((track) => !track.archived);
      const importedTasks = board.tasks.filter((task) => !task.archived);
      captureUndo(t('undo.importBoard'));
      restoreTracks(importedTracks);
      if (importedTasks.length > 0) {
        restoreTasks(importedTasks);
      }
      showToast(t('toast.boardImported'));
    }).catch(() => {
      showToast(t('toast.importError'));
    });
  };

  const handleMoveTask = (taskId: string, trackId: string, index?: number) => {
    // Бросок задачи в свою же позицию (перенос «туда же», фактически отмена
    // переноса) не меняет порядок и трек — такую точку undo/redo не создаём.
    const next = applyMove(
      undoStateRef.current.tasks,
      taskId,
      trackId,
      index,
    );
    if (isSameTaskOrder(next, undoStateRef.current.tasks)) return;
    captureUndo(t('undo.moveTask'));
    moveTask(taskId, trackId, index);
  };

  const handleMoveTrack = (trackId: string, targetIndex: number) => {
    captureUndo(t('undo.moveTrack'));
    moveTrack(trackId, targetIndex);
  };

  const handleDuplicateTaskDrag = (
    task: ITask,
    trackId: string,
    index: number,
  ) => {
    captureUndo(t('undo.duplicateTask'));
    const duplicate = { ...cloneTask(task), trackId };
    if (markCopyOnDuplicate) {
      duplicate.title = `${duplicate.title}${t('toast.copySuffix')}`;
    }
    insertTask(duplicate, trackId, index);
    showToast(t('toast.taskDuplicated'));
  };

  // Шифт-слияние: бросок задачи на задачу с зажатым шифтом. Первой в
  // заголовке и описании идёт задача-цель (та, на которую драгают):
  // заголовки объединяются через « / », описания — через «———» на
  // отдельной строке. Исполнители объединяются (все из обеих задач без
  // повторов). Тэги объединяются: тэги цели, затем уникальные тэги
  // драгаемой; дубль остаётся один. Цель остаётся на месте со своими полями
  // (тип, приоритет, статус, трек), драгаемая удаляется.
  const handleMergeTasks = (dragged: ITask, targetTaskId: string) => {
    const target = tasks.find((task) => task.id === targetTaskId);
    if (!target || target.id === dragged.id) return;
    captureUndo(t('undo.mergeTasks'));
    // Исполнители объединяются: все из обеих задач без повторов,
    // в порядке справочника.
    const mergedAssignees = ASSIGNEES.filter(
      (name) =>
        (target.assignees ?? []).includes(name) ||
        (dragged.assignees ?? []).includes(name),
    );
    const mergedTags = mergeTagLists(target.tags ?? [], dragged.tags ?? []);
    updateTask(target.id, {
      title: `${target.title.trim()} / ${dragged.title.trim()}`,
      description: [target.description.trim(), dragged.description.trim()]
        .filter(Boolean)
        .join('\n\n———\n\n'),
      // updateTask перезаписывает поля значениями драфта, поэтому поля
      // цели прокидываются явно — иначе тип, приоритет и исполнители
      // затрутся пустотой.
      type: target.type,
      priority: target.priority,
      assignees: mergedAssignees,
      tags: mergedTags,
    });
    deleteTasksWhere((task) => task.id === dragged.id);
  };

  const handleDuplicateTrackDrag = (track: ITrack, targetIndex: number) => {
    captureUndo(t('undo.duplicateTrack'));
    const suffix = markCopyOnDuplicate ? t('toast.copySuffix') : '';
    const newTrackId = crypto.randomUUID();
    const newTrack: ITrack = {
      id: newTrackId,
      name: `${track.name}${suffix}`,
      ...(track.color ? { color: track.color } : {}),
      ...(track.icon ? { icon: track.icon } : {}),
    };
    const newTasks: ITask[] = tasks
      .filter((task) => task.trackId === track.id && !task.archived)
      .map((task) => ({
        ...task,
        id: crypto.randomUUID(),
        trackId: newTrackId,
        title: `${task.title}${suffix}`,
      }));
    insertTrackForDuplicate(newTrack, targetIndex);
    addTasks(newTasks);
    showToast(t('toast.trackDuplicated'));
  };

  const [altDuplicateEnabled, setAltDuplicateEnabled] = useState<boolean>(() =>
    loadAltDuplicateEnabled(),
  );
  const [shiftMergeEnabled, setShiftMergeEnabled] = useState<boolean>(() =>
    loadShiftMergeEnabled(),
  );

  // Порталы стопки шифт-слияния: рендерятся в body вне transform-предка
  // (гост при драге получает rotate — Chrome не сэмплирует страницу за
  // панелькой внутри transform-предка и блюр «Объединить с» выключается).
  const mergeGhostRef = useRef<HTMLDivElement>(null);
  const mergeLabelRef = useRef<HTMLDivElement>(null);

  const {
    drag,
    targetTrackId,
    dropTarget,
    mergeTargetId,
    ghostRef,
    startDrag,
    wasDragging,
  } = useTaskDrag({
    onMoveTask: handleMoveTask,
    onDuplicateTask: handleDuplicateTaskDrag,
    onMergeTasks: handleMergeTasks,
    onDragStart: () => setContextMenu(null),
    allowAltDuplicate: altDuplicateEnabled,
    allowShiftMerge: shiftMergeEnabled,
    mergeGhostRef,
    mergeLabelRef,
  });

  const {
    drag: trackDrag,
    ghostRef: trackGhostRef,
    startTrackDrag,
    wasDragging: wasTrackDragging,
    targetIndex: trackDropIndex,
    duplicateIndex: trackDuplicateIndex,
    isCopy: trackIsCopy,
  } = useTrackDrag({
    onMoveTrack: handleMoveTrack,
    onDuplicateTrack: handleDuplicateTrackDrag,
    allowAltDuplicate: altDuplicateEnabled,
  });

  const [searchValue, setSearchValue] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [modalTask, setModalTask] = useState<ITask | null | undefined>(undefined);
  const [taskModalFromFocus, setTaskModalFromFocus] = useState(false);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<ITrack | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isSubscriptionOpen, setIsSubscriptionOpen] = useState(false);
  const [isHotkeysOpen, setIsHotkeysOpen] = useState(false);
  const [isHelpOpen, setIsHelpOpen] = useState(false);
  const [markCopyOnDuplicate, setMarkCopyOnDuplicate] = useState<boolean>(() =>
    loadMarkCopyOnDuplicate(),
  );
  const [saveTaskDraftOnClose, setSaveTaskDraftOnClose] = useState<boolean>(() =>
    loadSaveTaskDraftOnClose(),
  );
  const [contextMenu, setContextMenu] = useState<{
    task: ITask;
    rect: DOMRect;
  } | null>(null);
  const [clipboardTasks, setClipboardTasks] = useState<ITask[]>([]);

  const tracksScroller = useGrabScroll<HTMLDivElement>();

  const activeTasks = useMemo(
    () => tasks.filter((task) => !task.archived),
    [tasks],
  );

  const filteredTasks = useMemo(
    () =>
      activeTasks.filter(
        (task) =>
          matchesSearchQuery(task, searchValue, t) &&
          (!status || task.status === status),
      ),
    [activeTasks, searchValue, status, t],
  );

  const tasksByTrack = useMemo(() => {
    const map = new Map<string, ITask[]>();
    for (const track of tracks) {
      map.set(track.id, []);
    }
    for (const task of filteredTasks) {
      map.get(task.trackId)?.push(task);
    }
    return map;
  }, [tracks, filteredTasks]);

  const totalTasksByTrack = useMemo(() => {
    const map = new Map<string, number>();
    for (const track of tracks) {
      map.set(track.id, 0);
    }
    for (const task of activeTasks) {
      map.set(task.trackId, (map.get(task.trackId) ?? 0) + 1);
    }
    return map;
  }, [tracks, activeTasks]);

  const isFiltering = Boolean(searchValue.trim()) || Boolean(status);
  const emptyMessage = t(isFiltering ? 'empty.notFound' : 'empty.none');

  const openNewTaskModal = (trackId: string) => {
    setActiveTrackId(trackId);
    setTaskModalFromFocus(false);
    setModalTask(null);
  };
  const openEditTaskModal = (task: ITask) => {
    if (wasDragging()) return;
    setModalTask(task);
  };
  const closeModal = () => {
    setTaskModalFromFocus(false);
    setModalTask(undefined);
  };
  const closeSettings = () => setIsSettingsOpen(false);
  const closeSubscription = () => setIsSubscriptionOpen(false);
  const closeHotkeys = () => setIsHotkeysOpen(false);
  const closeHelp = () => setIsHelpOpen(false);
  const closeTrackModal = () => setIsTrackModalOpen(false);

  const openTrackEditModal = (track: ITrack) => {
    if (wasTrackDragging()) return;
    setEditingTrack(track);
  };
  const closeTrackEditModal = () => setEditingTrack(null);

  const applyTaskDraft = (draft: TaskDraft): boolean => {
    if (modalTask === null) {
      captureUndo(t('undo.createTask'));
      createTask(draft, activeTrackId ?? tracks[0].id);
      return true;
    } else if (modalTask) {
      // Если ничего не изменили, закрытие не должно создавать пустую точку в
      // истории undo/redo и перезаписывать задачу. Поля задачи могут храниться
      // как `undefined`, а модалка на открытии нормализует их к дефолтам
      // (тип/приоритет) и пустому списку (исполнители) — сравниваем в
      // нормализованном виде.
      const draftAssignees = draft.assignees ?? [];
      const taskAssignees = modalTask.assignees ?? [];
      const sameAssignees =
        draftAssignees.length === taskAssignees.length &&
        draftAssignees.every((name, index) => name === taskAssignees[index]);
      const draftTags = draft.tags ?? [];
      const taskTags = modalTask.tags ?? [];
      const sameTags =
        draftTags.length === taskTags.length &&
        draftTags.every((tag, index) => tag === taskTags[index]);
      const same =
        draft.title.trim() === modalTask.title.trim() &&
        draft.description.trim() === modalTask.description.trim() &&
        (draft.type ?? DEFAULT_TASK_TYPE) ===
          (modalTask.type ?? DEFAULT_TASK_TYPE) &&
        (draft.priority ?? DEFAULT_TASK_PRIORITY) ===
          (modalTask.priority ?? DEFAULT_TASK_PRIORITY) &&
        sameAssignees &&
        sameTags;
      if (same) return false;
      captureUndo(t('undo.updateTask'));
      updateTask(modalTask.id, draft);
      return true;
    }
    return false;
  };

  const handleModalSubmit = (draft: TaskDraft) => {
    // Тост на закрытие с сохранением: Shift+S и крестик/оверлей/драг
    // при «Сохранять задачу при закрытии» идут через этот обработчик.
    // Редактирование без изменений ничего не применяет — тоста нет.
    const applied = applyTaskDraft(draft);
    if (modalTask === null) {
      showToast(t('toast.taskCreated'));
    } else if (applied) {
      showToast(t('toast.taskSaved'));
    }
    closeModal();
  };

  const handleModalSaveKeepOpen = (draft: TaskDraft) => {
    if (modalTask === null) {
      captureUndo(t('undo.createTask'));
      const created = createTask(draft, activeTrackId ?? tracks[0].id);
      setModalTask(created);
      showToast(t('toast.taskCreated'));
    } else if (modalTask && applyTaskDraft(draft)) {
      setModalTask({ ...modalTask, ...draft });
      showToast(t('toast.taskSaved'));
    }
  };

  const applyTrackCreate = (name: string, color?: TrackColor, icon?: TrackIcon) => {
    captureUndo(t('undo.createTrack'));
    createTrack(name, color, icon);
    showToast(t('toast.trackCreated'));
  };

  const handleTrackCreate = (name: string, color?: TrackColor, icon?: TrackIcon) => {
    applyTrackCreate(name, color, icon);
    closeTrackModal();
  };

  const handleTrackCreateKeepOpen = (name: string, color?: TrackColor, icon?: TrackIcon) => {
    applyTrackCreate(name, color, icon);
  };

  const handleMarkCopyOnDuplicateChange = (next: boolean) => {
    setMarkCopyOnDuplicate(next);
    saveMarkCopyOnDuplicate(next);
  };

  const handleSaveTaskDraftOnCloseChange = (next: boolean) => {
    setSaveTaskDraftOnClose(next);
    saveSaveTaskDraftOnClose(next);
  };

  const handleAltDuplicateEnabledChange = (next: boolean) => {
    setAltDuplicateEnabled(next);
    saveAltDuplicateEnabled(next);
  };

  const handleShiftMergeEnabledChange = (next: boolean) => {
    setShiftMergeEnabled(next);
    saveShiftMergeEnabled(next);
  };

  const handleArchiveTask = (id: string) => {
    captureUndo(t('undo.archiveTask'));
    archiveTask(id);
    showToast(t('toast.taskArchived'));
  };

  const handleToggleTaskStatus = (id: string) => {
    captureUndo(t('undo.toggleStatus'));
    toggleTaskStatus(id);
  };

  const handleTaskContextMenu = (
    event: React.MouseEvent<HTMLElement>,
    task: ITask,
  ) => {
    event.preventDefault();
    event.stopPropagation();
    if (contextMenu && contextMenu.task.id === task.id) return;
    const rect = (event.currentTarget as HTMLElement).getBoundingClientRect();
    setContextMenu({ task, rect });
  };

  const closeTaskContextMenu = () => setContextMenu(null);

  const cloneTask = (task: ITask): ITask => ({
    ...task,
    id: crypto.randomUUID(),
  });

  const handleEditTaskFromMenu = () => {
    if (!contextMenu) return;
    setTaskModalFromFocus(true);
    openEditTaskModal(contextMenu.task);
  };

  const handleCopyTask = () => {
    if (!contextMenu) return;
    setClipboardTasks([contextMenu.task]);
    showToast(t('toast.taskCopied'));
  };

  const handleCutTask = () => {
    if (!contextMenu) return;
    captureUndo(t('undo.cutTask'));
    setClipboardTasks([contextMenu.task]);
    archiveTask(contextMenu.task.id);
    showToast(t('toast.taskCut'));
  };

  const handlePasteTask = () => {
    if (!contextMenu || clipboardTasks.length === 0) return;
    captureUndo(t('undo.pasteTask'));
    const pasted = {
      ...cloneTask(clipboardTasks[0]),
      trackId: contextMenu.task.trackId,
    };
    insertTaskAfter(contextMenu.task.id, pasted);
    showToast(t('toast.taskPasted'));
  };

  const handleDuplicateTask = () => {
    if (!contextMenu) return;
    captureUndo(t('undo.duplicateTask'));
    const duplicate = cloneTask(contextMenu.task);
    if (markCopyOnDuplicate) {
      duplicate.title = `${duplicate.title}${t('toast.copySuffix')}`;
    }
    insertTaskAfter(contextMenu.task.id, duplicate);
    showToast(t('toast.taskDuplicated'));
  };

  const handleArchiveSingleTask = () => {
    if (!contextMenu) return;
    captureUndo(t('undo.archiveTask'));
    archiveTask(contextMenu.task.id);
    setClipboardTasks((prev) =>
      prev.some((task) => task.id === contextMenu.task.id)
        ? prev.filter((task) => task.id !== contextMenu.task.id)
        : prev,
    );
    showToast(t('toast.taskArchived'));
  };

  const handleCutTrackTasks = (track: ITrack) => {
    const trackTasks = tasks.filter(
      (task) => task.trackId === track.id && !task.archived,
    );
    if (trackTasks.length === 0) {
      showToast(t('toast.noTasksToCut'));
      return;
    }
    captureUndo(t('undo.cutTasks'));
    setClipboardTasks(trackTasks);
    trackTasks.forEach((task) => archiveTask(task.id));
    showToast(t('toast.tasksCutCount', { count: trackTasks.length }));
  };

  const handleCopyTrackTasks = (track: ITrack) => {
    const trackTasks = tasks.filter(
      (task) => task.trackId === track.id && !task.archived,
    );
    if (trackTasks.length === 0) {
      showToast(t('toast.noTasksToCopy'));
      return;
    }
    setClipboardTasks(trackTasks);
    showToast(t('toast.tasksCopiedCount', { count: trackTasks.length }));
  };

  const handlePasteTrackTasks = (track: ITrack) => {
    if (clipboardTasks.length === 0) return;
    captureUndo(t('undo.pasteTasks'));
    const pasted = clipboardTasks.map((task) => ({
      ...cloneTask(task),
      trackId: track.id,
    }));
    addTasks(pasted);
    showToast(t('toast.tasksPastedCount', { count: pasted.length }));
  };

  const handleRenameTrack = (trackId: string, name: string, color?: TrackColor, icon?: TrackIcon) => {
    captureUndo(t('undo.renameTrack'));
    renameTrack(trackId, name, color, icon);
    // Тост на закрытие с сохранением (Shift+S/ Cmd/Ctrl+Shift+S) и просто
    // на сохранение правок трека.
    showToast(t('toast.trackSaved'));
  };

  const handleDuplicateTrack = (track: ITrack) => {
    captureUndo(t('undo.duplicateTrack'));
    const index = tracks.findIndex((item) => item.id === track.id);
    const newTrackId = crypto.randomUUID();
    const suffix = markCopyOnDuplicate ? t('toast.copySuffix') : '';
    const newTrack: ITrack = {
      id: newTrackId,
      name: `${track.name}${suffix}`,
      ...(track.color ? { color: track.color } : {}),
      ...(track.icon ? { icon: track.icon } : {}),
    };
    const newTasks: ITask[] = tasks
      .filter((task) => task.trackId === track.id && !task.archived)
      .map((task) => ({
        ...task,
        id: crypto.randomUUID(),
        trackId: newTrackId,
        title: `${task.title}${suffix}`,
      }));
    insertTrack(newTrack, index + 1);
    addTasks(newTasks);
    showToast(t('toast.trackDuplicated'));
  };

  const handleTrackSort = (trackId: string, sort: TrackSort) => {
    captureUndo(t('undo.sortTasks'));
    sortTasksInTrack(trackId, sort);
  };

  const handleArchiveTrack = (trackId: string) => {
    captureUndo(t('undo.archiveTrack'));
    archiveTrack(trackId);
    showToast(t('toast.trackArchived'));
  };

  const handleArchiveTasks = (trackId: string) => {
    captureUndo(t('undo.archiveTasks'));
    archiveTasksFromTrack(trackId);
    showToast(t('toast.tasksArchived'));
  };

  // «Удалить архив» в настройках: сносит заархивированные треки и задачи в
  // них (включая незаархивированные записи удалённых треков), а также
  // отдельные заархивированные задачи активных треков. Активное остаётся.
  const handleDeleteArchive = useCallback(() => {
    captureUndo(t('undo.deleteArchive'));
    const archivedTrackIds = new Set(
      undoStateRef.current.tracks
        .filter((track) => track.archived)
        .map((track) => track.id),
    );
    deleteTasksWhere(
      (task) => !!task.archived || archivedTrackIds.has(task.trackId),
    );
    deleteTracksWhere((track) => !!track.archived);
    showToast(t('toast.archiveDeleted'));
  }, [captureUndo, deleteTasksWhere, deleteTracksWhere, showToast]);

  // «Заархивировать всё» в настройках: переносит все активные треки и задачи
  // в архив. Уже заархивированные данные остаются как были (идемпотентно).
  const handleArchiveAll = useCallback(() => {
    captureUndo(t('undo.archiveAll'));
    archiveAllTracks();
    archiveAllTasks();
    showToast(t('toast.archiveAll'));
  }, [captureUndo, archiveAllTracks, archiveAllTasks, showToast]);

  const handleUndo = useCallback(() => {
    const result = undo({
      tasks: undoStateRef.current.tasks,
      tracks: undoStateRef.current.tracks,
    });
    if (!result) return;
    restoreTasks(result.snapshot.tasks);
    restoreTracks(result.snapshot.tracks);
    showToast(result.label);
  }, [undo, restoreTasks, restoreTracks, showToast]);

  const handleRedo = useCallback(() => {
    const result = redo({
      tasks: undoStateRef.current.tasks,
      tracks: undoStateRef.current.tracks,
    });
    if (!result) return;
    restoreTasks(result.snapshot.tasks);
    restoreTracks(result.snapshot.tracks);
    showToast(result.label);
  }, [redo, restoreTasks, restoreTracks, showToast]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (isHelpOpen || isSubscriptionOpen) return;
      if (!(event.metaKey || event.ctrlKey)) return;
      const target = event.target as HTMLElement | null;
      // В текстовых полях и редакторе описания (contenteditable, включая
      // CodeMirror) отмена/повтор — локальная история редактора.
      if (target?.closest('input, textarea, [contenteditable="true"], [contenteditable="plaintext-only"]')) return;
      if (event.shiftKey && event.code === 'KeyZ') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (event.code === 'KeyY') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (!event.shiftKey && event.code === 'KeyZ') {
        event.preventDefault();
        handleUndo();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo, isHelpOpen, isSubscriptionOpen]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!hotkeysEnabled) return;
      if (!event.shiftKey || event.code !== 'KeyT') return;
      if (
        modalTask !== undefined ||
        isSettingsOpen ||
        isHotkeysOpen ||
        isHelpOpen ||
        isSubscriptionOpen ||
        isTrackModalOpen ||
        editingTrack !== null
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      event.preventDefault();
      setIsTrackModalOpen(true);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [hotkeysEnabled, modalTask, isSettingsOpen, isHotkeysOpen, isHelpOpen, isSubscriptionOpen, isTrackModalOpen, editingTrack]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!hotkeysEnabled) return;
      if (!event.shiftKey || event.code !== 'KeyN') return;
      if (
        modalTask !== undefined ||
        isSettingsOpen ||
        isHotkeysOpen ||
        isHelpOpen ||
        isSubscriptionOpen ||
        isTrackModalOpen ||
        editingTrack !== null
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      event.preventDefault();
      // Если треков нет — открываем модалку создания трека; иначе — модалку
      // создания задачи в первый слева (неархивный) трек.
      const firstTrack = tracks.find((track) => !track.archived);
      if (!firstTrack) {
        setIsTrackModalOpen(true);
      } else {
        setActiveTrackId(firstTrack.id);
        setTaskModalFromFocus(false);
        setModalTask(null);
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [hotkeysEnabled, modalTask, isSettingsOpen, isHotkeysOpen, isHelpOpen, isSubscriptionOpen, isTrackModalOpen, editingTrack, tracks]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!hotkeysEnabled) return;
      if (!event.shiftKey || event.code !== 'KeyS') return;
      if (
        modalTask !== undefined ||
        isSettingsOpen ||
        isHotkeysOpen ||
        isHelpOpen ||
        isSubscriptionOpen ||
        isTrackModalOpen ||
        editingTrack !== null
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      event.preventDefault();
      void handleExportReserve();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [hotkeysEnabled, handleExportReserve, modalTask, isSettingsOpen, isHotkeysOpen, isHelpOpen, isSubscriptionOpen, isTrackModalOpen, editingTrack]);

  useEffect(() => {
    if (!contextMenu) return;
    const handlePointerDown = (event: globalThis.PointerEvent) => {
      const target = event.target as HTMLElement;
      if (
        target.closest('.task-focus-card, .task-context-menu')
      ) {
        return;
      }
      closeTaskContextMenu();
    };
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') closeTaskContextMenu();
    };
    const handleScroll = () => closeTaskContextMenu();
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('scroll', handleScroll, true);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('keydown', handleKeyDown);
      document.removeEventListener('scroll', handleScroll, true);
    };
  }, [contextMenu]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!hotkeysEnabled) return;
      if (event.code !== 'Slash') return;
      if (
        modalTask !== undefined ||
        isSettingsOpen ||
        isHotkeysOpen ||
        isHelpOpen ||
        isSubscriptionOpen ||
        isTrackModalOpen ||
        editingTrack !== null
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      event.preventDefault();
      searchInputRef.current?.focus();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [hotkeysEnabled, modalTask, isSettingsOpen, isHotkeysOpen, isHelpOpen, isSubscriptionOpen, isTrackModalOpen, editingTrack]);

  const activeTracks = useMemo(
    () => tracks.filter((track) => !track.archived),
    [tracks],
  );

  const sourceTrackIndex = trackDrag
    ? activeTracks.findIndex((item) => item.id === trackDrag.track.id)
    : -1;

  const taskSourceTrack = drag
    ? tracks.find((track) => track.id === drag.task.trackId)
    : undefined;
  const taskTargetTrack = drag
    ? tracks.find((track) => track.id === targetTrackId)
    : undefined;
  const taskGhostTrackId = taskTargetTrack
    ? taskTargetTrack.color
    : taskSourceTrack?.color;

  // Задача под курсором в режиме шифт-слияния: появляется стопкой
  // под гостом. Драгаемую саму на себя не объединяют.
  const mergeTargetTask =
    drag && mergeTargetId && mergeTargetId !== drag.task.id
      ? tasks.find((task) => task.id === mergeTargetId)
      : undefined;

  // Плавный приезд карточки цели — только при первом наведении внутри
  // трека: трек текущей цели сравнивается с треком предыдущей (реф
  // держит трек из последнего закоммиченного рендера). Подмена внутри
  // того же трека — мгновенная, с покачиванием.
  const prevMergeTrackIdRef = useRef<string | null>(null);
  const mergeTrackId = mergeTargetTask?.trackId ?? null;

  useEffect(() => {
    if (!drag) {
      // Драг закончился: память трека сбрасывается, чтобы первое наведение
      // нового драга снова сыграло приезд.
      prevMergeTrackIdRef.current = null;
    } else if (mergeTargetId === drag.task.id) {
      // Наведение на саму себя (id драгаемой карточки от findMergeTarget):
      // стопка скрыта, память подмены сбрасывается — следующее наведение
      // на любую задачу снова сыграет приезд (поднятие + блюр), а не
      // мгновенную подмену с покачиванием.
      prevMergeTrackIdRef.current = null;
    } else if (mergeTrackId !== null) {
      // Проход через гэп 4px между карточками во время драга (нет цели)
      // не сбрасывает трек — иначе подмена в том же треке сыграла бы приезд.
      prevMergeTrackIdRef.current = mergeTrackId;
    }
  }, [drag, mergeTargetId, mergeTrackId]);

  // Решение об анимации замораживается на ключ цели и живёт в рефе:
  // на ререндах с той же целью класс не пересчитывается, иначе смена
  // класса на живом элементе перезапустила бы анимацию (Shift посреди
  // драга включает граб-режим и ререндерит TaskManager с той же целью).
  const mergeStackRef = useRef<{ key: string | null; cls: string }>({
    key: null,
    cls: 'drag-task-backdrop--stack-in',
  });
  const targetKey = mergeTargetTask?.id ?? null;
  if (targetKey !== mergeStackRef.current.key) {
    mergeStackRef.current = {
      key: targetKey,
      cls:
        targetKey === null ||
        mergeTargetTask!.trackId !== prevMergeTrackIdRef.current
          ? 'drag-task-backdrop--stack-in'
          : 'drag-task-backdrop--stack-sway',
    };
  }
  const mergeStackClass = targetKey === null ? '' : mergeStackRef.current.cls;

  // Синхронизация порталов стопки с гостом при появлении цели (и при
  // подмене): left/top госта уже переехали инлайном от pointermove, а
  // React-стиль обёртки держит стартовые координаты драга; высота бокса
  // госта нужна, чтобы панелька считалась от его центра.
  useLayoutEffect(() => {
    const ghost = ghostRef.current;
    const float = mergeGhostRef.current;
    if (targetKey === null || !ghost || !float) return;
    float.style.height = `${ghost.offsetHeight}px`;
    syncMergeGhost(ghost, float, mergeLabelRef.current);
  }, [targetKey]);

  const getTrackDropGapClass = (track: ITrack): string => {
    if (!trackDrag) return '';
    if (trackIsCopy && trackDuplicateIndex != null) {
      const idx = activeTracks.findIndex((item) => item.id === track.id);
      if (trackDuplicateIndex === idx) return 'track--drop-gap';
      if (
        trackDuplicateIndex === activeTracks.length &&
        idx === activeTracks.length - 1
      ) {
        return 'track--drop-gap-end';
      }
      return '';
    }
    if (track.id === trackDrag.track.id) return '';
    if (trackDropIndex === sourceTrackIndex) return '';
    const others = activeTracks.filter((item) => item.id !== trackDrag.track.id);
    const idx = others.findIndex((item) => item.id === track.id);
    if (idx === trackDropIndex) return 'track--drop-gap';
    if (trackDropIndex === others.length && idx === others.length - 1) {
      return 'track--drop-gap-end';
    }
    return '';
  };

  return (
    <>
      <Header
        userName={userName}
        avatarEmotion={avatarEmotion}
        searchValue={searchValue}
        status={status}
        onSearchChange={setSearchValue}
        onStatusChange={setStatus}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenSubscription={() => setIsSubscriptionOpen(true)}
        onOpenHotkeys={() => setIsHotkeysOpen(true)}
        onOpenHelp={() => setIsHelpOpen(true)}
        onLogout={onLogout}
        onImportBoard={handleImportBoard}
        onExportBoard={handleExportBoard}
        searchInputRef={searchInputRef}
      />

      <main className="main-content-wrapper">
        <div className="main-content">
          <div
            className="tracks-scroller"
            ref={tracksScroller.ref}
            onPointerDown={tracksScroller.onPointerDown}
            onPointerCancel={tracksScroller.onPointerCancel}
            data-grab={tracksScroller.isGrabMode}
            data-grabbing={tracksScroller.isGrabbing}
          >
            <div className="tracks">
              {activeTracks.map((track) => {
                return (
                  <Track
                    key={track.id}
                    track={track}
                    tasks={tasksByTrack.get(track.id) ?? []}
                    taskCount={totalTasksByTrack.get(track.id) ?? 0}
                    emptyMessage={emptyMessage}
                    isDropTarget={targetTrackId === track.id}
                    isDragSource={trackDrag?.track.id === track.id}
                    draggingTaskId={drag?.task.id ?? null}
                    taskDropTarget={targetTrackId === track.id ? dropTarget : null}
                    dropGapClass={getTrackDropGapClass(track)}
                    onAddTask={() => openNewTaskModal(track.id)}
                    onEdit={openEditTaskModal}
                    onToggleStatus={handleToggleTaskStatus}
                    onCardPointerDown={(event, task) => {
                      if (tracksScroller.isGrabMode) return;
                      startDrag(event, task);
                    }}
                    onTaskContextMenu={handleTaskContextMenu}
                    onHeaderPointerDown={(event) => {
                      if (tracksScroller.isGrabMode) return;
                      startTrackDrag(event, track);
                    }}
                    onEditTrack={openTrackEditModal}
                    onDuplicateTrack={handleDuplicateTrack}
                    onCutTrackTasks={handleCutTrackTasks}
                    onCopyTrackTasks={handleCopyTrackTasks}
                    onPasteTrackTasks={handlePasteTrackTasks}
                    canPaste={clipboardTasks.length > 0}
                    onSortTrack={handleTrackSort}
                    onArchiveTrack={handleArchiveTrack}
                    onArchiveTasks={handleArchiveTasks}
                  />
                );
              })}

              <button
                type="button"
                className="track track--new"
                onClick={() => setIsTrackModalOpen(true)}
              >
                <span className="track__new-label">{t('track.new')}</span>
                <IconTrackAdd className="track__new-icon icon-24" />
              </button>
            </div>
          </div>
        </div>
      </main>

      <TaskModal
        open={modalTask !== undefined}
        task={modalTask ?? null}
        instantOverlay={taskModalFromFocus}
        onClose={closeModal}
        onSubmit={handleModalSubmit}
        onSaveKeepOpen={handleModalSaveKeepOpen}
        saveTaskDraftOnClose={saveTaskDraftOnClose}
        onArchive={(id) => {
          handleArchiveTask(id);
          closeModal();
        }}
      />

      <SettingsModal
        open={isSettingsOpen}
        theme={theme}
        markCopyOnDuplicate={markCopyOnDuplicate}
        saveTaskDraftOnClose={saveTaskDraftOnClose}
        altDuplicateEnabled={altDuplicateEnabled}
        shiftMergeEnabled={shiftMergeEnabled}
        onThemeChange={onThemeChange}
        onMarkCopyOnDuplicateChange={handleMarkCopyOnDuplicateChange}
        onSaveTaskDraftOnCloseChange={handleSaveTaskDraftOnCloseChange}
        onAltDuplicateEnabledChange={handleAltDuplicateEnabledChange}
        onShiftMergeEnabledChange={handleShiftMergeEnabledChange}
        onDeleteArchive={handleDeleteArchive}
        onArchiveAll={handleArchiveAll}
        onDeleteAllData={onDeleteAllData}
        onClose={closeSettings}
      />

      <AccountModal
        open={isSubscriptionOpen}
        userName={userName}
        uiColor={uiColor}
        avatarEmotion={avatarEmotion}
        onUiColorChange={setUiColor}
        onAvatarEmotionChange={setAvatarEmotion}
        onSave={onUpdateUser}
        onClose={closeSubscription}
      />

      <HotkeysModal open={isHotkeysOpen} onClose={closeHotkeys} />
      <HelpModal open={isHelpOpen} onClose={closeHelp} />

      <TrackModal
        open={isTrackModalOpen}
        onClose={closeTrackModal}
        onSubmit={handleTrackCreate}
        onSaveKeepOpen={handleTrackCreateKeepOpen}
      />

      <TrackEditModal
        open={editingTrack !== null}
        track={editingTrack ?? undefined}
        onClose={closeTrackEditModal}
        onSave={handleRenameTrack}
        onArchive={handleArchiveTrack}
      />

      {drag && (
        <div
          ref={ghostRef}
          className="drag-ghost"
          style={{
            width: drag.width,
            left: drag.x - drag.offsetX,
            top: drag.y - drag.offsetY,
          }}
        >
          <div
            className="drag-task-backdrop"
            style={
              taskGhostTrackId
                ? {
                    ['--track-color' as string]: `var(--track-${taskGhostTrackId})`,
                  }
                : undefined
            }
          >
            <div className="task task--drag-source">
              <TaskCard task={drag.task} />
            </div>
          </div>
        </div>
      )}
      {drag && mergeTargetTask && (
        <>
          {/* Стопка-цель: портал в body — бокс-копия госта с его rotate.
              Внутри transform-предка Chrome не сэмплирует страницу за
              панелькой (см. syncMergeGhost в useTaskDrag). */}
          {createPortal(
            <div
              ref={mergeGhostRef}
              className="drag-ghost__merge-float"
              style={{
                width: drag.width,
                left: drag.x - drag.offsetX,
                top: drag.y - drag.offsetY,
              }}
            >
              <div
                key={mergeTargetTask.id}
                className={`drag-task-backdrop ${mergeStackClass}`}
                style={
                  taskGhostTrackId
                    ? {
                        ['--track-color' as string]: `var(--track-${taskGhostTrackId})`,
                      }
                    : undefined
                }
              >
                <div className="task">
                  <TaskCard task={mergeTargetTask} />
                </div>
              </div>
            </div>,
            document.body,
          )}
          {/* Панелька «Объединить с»: неповёрнутый родитель, позиция
              вычисляется геометрией повёрнутой сборки; rotate висит на
              самой панели — transform на элементе блюр не ломает. */}
          {createPortal(
            <p ref={mergeLabelRef} className="drag-ghost__merge-label">
              {t('drag.mergeLabel')}
            </p>,
            document.body,
          )}
        </>
      )}
    {trackDrag && (
        <div
          ref={trackGhostRef}
          className="drag-ghost drag-ghost--track"
          style={{
            width: trackDrag.width,
            left: trackDrag.x - trackDrag.offsetX,
            top: trackDrag.y - trackDrag.offsetY,
            ['--track-ghost-max-height' as string]:
              trackDrag.maxHeight != null
                ? `${trackDrag.maxHeight}px`
                : undefined,
          }}
        >
          <Track
            track={trackDrag.track}
            tasks={tasksByTrack.get(trackDrag.track.id) ?? []}
            taskCount={totalTasksByTrack.get(trackDrag.track.id) ?? 0}
            emptyMessage={emptyMessage}
            isDropTarget={false}
            isDragSource={false}
            draggingTaskId={null}
            onAddTask={() => {}}
            onEdit={() => {}}
            onToggleStatus={() => {}}
            onCardPointerDown={() => {}}
            onTaskContextMenu={() => {}}
            onHeaderPointerDown={() => {}}
            onEditTrack={() => {}}
            onDuplicateTrack={() => {}}
            onCutTrackTasks={() => {}}
            onCopyTrackTasks={() => {}}
            onPasteTrackTasks={() => {}}
            onSortTrack={() => {}}
            onArchiveTrack={() => {}}
            onArchiveTasks={() => {}}
          />
        </div>
      )}

      {contextMenu && (
        <div
          className="task-focus-overlay"
          onPointerDown={closeTaskContextMenu}
        >
          {(() => {
            const focusTask =
              tasks.find((item) => item.id === contextMenu.task.id) ??
              contextMenu.task;
            const focusColor = tracks.find(
              (track) => track.id === focusTask.trackId,
            )?.color;
            return (
              <div
                className="task-focus-card"
                style={{
                  left: contextMenu.rect.left,
                  top: contextMenu.rect.top,
                  width: contextMenu.rect.width,
                  ...(focusColor
                    ? {
                        ['--track-color' as string]: `var(--track-${focusColor})`,
                      }
                    : {}),
                }}
                onPointerDown={(event) => {
                  event.stopPropagation();
                  startDrag(
                    event,
                    focusTask,
                    event.currentTarget as HTMLElement,
                  );
                }}
              >
                <TaskCard
                  task={focusTask}
                  onToggleStatus={handleToggleTaskStatus}
                />
              </div>
            );
          })()}
        </div>
      )}

      {contextMenu && (
        <TaskContextMenu
          rect={contextMenu.rect}
          canPaste={clipboardTasks.length > 0}
          onClose={closeTaskContextMenu}
          onEdit={handleEditTaskFromMenu}
          onCut={handleCutTask}
          onCopy={handleCopyTask}
          onPaste={handlePasteTask}
          onDuplicate={handleDuplicateTask}
          onArchive={handleArchiveSingleTask}
        />
      )}
    </>
  );
}
