import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Header } from '../../components/Header/Header';
import { Track } from '../../components/Track/Track';
import { TaskCard } from '../../components/TaskList/TaskCard';
import { TaskModal } from '../../components/Modals/TaskModal';
import { SettingsModal } from '../../components/Modals/SettingsModal';
import { TrackModal } from '../../components/Modals/TrackModal';
import { TrackEditModal } from '../../components/Modals/TrackEditModal';
import { IconTrackAdd } from '../../components/Icons';
import { useTasks } from '../../hooks/useTasks';
import { useTracks } from '../../hooks/useTracks';
import { useTaskDrag } from '../../hooks/useTaskDrag';
import { useTrackDrag } from '../../hooks/useTrackDrag';
import { useUndo } from '../../hooks/useUndo';
import { useGrabScroll } from '../../hooks/useGrabScroll';
import { useToast } from '../../components/Toast/ToastContext';
import { ITask, TaskDraft, TaskStatus } from '../../types/task';
import { ITrack, TrackColor, TrackIcon, TrackSort } from '../../types/track';
import { ThemeMode } from '../../types/theme';
import {
  loadMarkCopyOnDuplicate,
  saveMarkCopyOnDuplicate,
} from '../../utils/settingsStorage';
import { downloadBoard, isFileSystemAccessSupported, readBoardFile, saveBoardWithFilePicker, serializeBoard } from '../../utils/boardStorage';
import { TaskContextMenu } from '../../components/TaskList/TaskContextMenu';

interface TaskManagerProps {
  userName: string;
  onLogout: () => void;
  onUpdateUser: (name: string, password?: string) => void;
  theme: ThemeMode;
  onThemeChange: (theme: ThemeMode) => void;
}

export function TaskManager({
  userName,
  onLogout,
  onUpdateUser,
  theme,
  onThemeChange,
}: TaskManagerProps) {
  const {
    tracks,
    createTrack,
    renameTrack,
    insertTrack,
    archiveTrack,
    moveTrack,
    insertTrackForDuplicate,
    restoreTracks,
  } = useTracks();
  const {
    tasks,
    createTask,
    updateTask,
    archiveTask,
    addTasks,
    archiveTasksFromTrack,
    sortTasksInTrack,
    toggleTaskStatus,
    moveTask,
    restoreTasks,
    insertTask,
    insertTaskAfter,
  } = useTasks(tracks);
  const { capture, undo, redo } = useUndo();
  const { showToast } = useToast();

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
      showToast('Трек «Резерв» не найден');
      return;
    }
    const reserveTasks = undoStateRef.current.tasks.filter(
      (task) => !task.archived && task.trackId === reserveTrack.id,
    );
    const content = serializeBoard([reserveTrack], reserveTasks);

    if (!isFileSystemAccessSupported()) {
      downloadBoard(RESERVE_EXPORT_FILENAME, content);
      showToast('Файл скачан в «Загрузки» — браузер не поддерживает запись в папку');
      return;
    }
    try {
      const saved = await saveBoardWithFilePicker(RESERVE_EXPORT_FILENAME, content);
      if (saved) {
        showToast('Трек «Резерв» экспортирован в файл');
      }
    } catch (error) {
      console.error('Ошибка экспорта трека «Резерв»:', error);
      showToast('Не удалось экспортировать трек «Резерв»');
    }
  }, [showToast]);

  const handleImportBoard = (file: File) => {
    void readBoardFile(file).then((board) => {
      if (!board) {
        showToast('Не удалось импортировать доску');
        return;
      }
      const importedTracks = board.tracks.filter((track) => !track.archived);
      const importedTasks = board.tasks.filter((task) => !task.archived);
      captureUndo('Импорт доски отменён');
      restoreTracks(importedTracks);
      if (importedTasks.length > 0) {
        restoreTasks(importedTasks);
      }
      showToast('Доска импортирована');
    }).catch(() => {
      showToast('Не удалось импортировать доску');
    });
  };

  const handleMoveTask = (taskId: string, trackId: string, index?: number) => {
    captureUndo('Перенос задачи отменён');
    moveTask(taskId, trackId, index);
  };

  const handleMoveTrack = (trackId: string, targetIndex: number) => {
    captureUndo('Перенос трека отменён');
    moveTrack(trackId, targetIndex);
  };

  const handleDuplicateTaskDrag = (
    task: ITask,
    trackId: string,
    index: number,
  ) => {
    captureUndo('Дублирование задачи отменено');
    const duplicate = { ...cloneTask(task), trackId };
    if (markCopyOnDuplicate) {
      duplicate.title = `${duplicate.title} (копия)`;
    }
    insertTask(duplicate, trackId, index);
    showToast('Задача продублирована');
  };

  const handleDuplicateTrackDrag = (track: ITrack, targetIndex: number) => {
    captureUndo('Дублирование трека отменено');
    const suffix = markCopyOnDuplicate ? ' (копия)' : '';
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
    showToast('Трек продублирован');
  };

  const { drag, targetTrackId, dropTarget, ghostRef, startDrag, wasDragging } =
    useTaskDrag({
      onMoveTask: handleMoveTask,
      onDuplicateTask: handleDuplicateTaskDrag,
      onDragStart: () => setContextMenu(null),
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
  const [markCopyOnDuplicate, setMarkCopyOnDuplicate] = useState<boolean>(() =>
    loadMarkCopyOnDuplicate(),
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

  const filteredTasks = useMemo(() => {
    const query = searchValue.trim().toLowerCase();
    return activeTasks.filter((task) => {
      const searchMatches =
        !query ||
        task.title.toLowerCase().includes(query) ||
        task.description.toLowerCase().includes(query);
      const statusMatches = !status || task.status === status;
      return searchMatches && statusMatches;
    });
  }, [activeTasks, searchValue, status]);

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
  const emptyMessage = isFiltering ? 'Ничего не нашлось' : 'Нет задач';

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
  const closeTrackModal = () => setIsTrackModalOpen(false);

  const openTrackEditModal = (track: ITrack) => {
    if (wasTrackDragging()) return;
    setEditingTrack(track);
  };
  const closeTrackEditModal = () => setEditingTrack(null);

  const handleModalSubmit = (draft: TaskDraft) => {
    if (modalTask === null) {
      captureUndo('Создание задачи отменено');
      createTask(draft, activeTrackId ?? tracks[0].id);
      showToast('Задача создана');
    } else if (modalTask) {
      captureUndo('Изменение задачи отменено');
      updateTask(modalTask.id, draft);
    }
    closeModal();
  };

  const handleTrackCreate = (name: string, color?: TrackColor, icon?: TrackIcon) => {
    captureUndo('Создание трека отменено');
    createTrack(name, color, icon);
    showToast('Трек создан');
    closeTrackModal();
  };

  const handleMarkCopyOnDuplicateChange = (next: boolean) => {
    setMarkCopyOnDuplicate(next);
    saveMarkCopyOnDuplicate(next);
  };

  const handleArchiveTask = (id: string) => {
    captureUndo('Архивация задачи отменена');
    archiveTask(id);
    showToast('Задача архивирована');
  };

  const handleToggleTaskStatus = (id: string) => {
    captureUndo('Изменение статуса задачи отменено');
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
    showToast('Задача скопирована');
  };

  const handleCutTask = () => {
    if (!contextMenu) return;
    captureUndo('Вырезание задачи отменено');
    setClipboardTasks([contextMenu.task]);
    archiveTask(contextMenu.task.id);
    showToast('Задача вырезана');
  };

  const handlePasteTask = () => {
    if (!contextMenu || clipboardTasks.length === 0) return;
    captureUndo('Вставка задачи отменена');
    const pasted = {
      ...cloneTask(clipboardTasks[0]),
      trackId: contextMenu.task.trackId,
    };
    insertTaskAfter(contextMenu.task.id, pasted);
    showToast('Задача вставлена');
  };

  const handleDuplicateTask = () => {
    if (!contextMenu) return;
    captureUndo('Дублирование задачи отменено');
    const duplicate = cloneTask(contextMenu.task);
    if (markCopyOnDuplicate) {
      duplicate.title = `${duplicate.title} (копия)`;
    }
    insertTaskAfter(contextMenu.task.id, duplicate);
    showToast('Задача продублирована');
  };

  const handleArchiveSingleTask = () => {
    if (!contextMenu) return;
    captureUndo('Архивация задачи отменена');
    archiveTask(contextMenu.task.id);
    setClipboardTasks((prev) =>
      prev.some((task) => task.id === contextMenu.task.id)
        ? prev.filter((task) => task.id !== contextMenu.task.id)
        : prev,
    );
    showToast('Задача архивирована');
  };

  const handleCutTrackTasks = (track: ITrack) => {
    const trackTasks = tasks.filter(
      (task) => task.trackId === track.id && !task.archived,
    );
    if (trackTasks.length === 0) {
      showToast('Нет задач для вырезания');
      return;
    }
    captureUndo('Вырезание задач отменено');
    setClipboardTasks(trackTasks);
    trackTasks.forEach((task) => archiveTask(task.id));
    showToast(`Задачи вырезаны: ${trackTasks.length}`);
  };

  const handleCopyTrackTasks = (track: ITrack) => {
    const trackTasks = tasks.filter(
      (task) => task.trackId === track.id && !task.archived,
    );
    if (trackTasks.length === 0) {
      showToast('Нет задач для копирования');
      return;
    }
    setClipboardTasks(trackTasks);
    showToast(`Задачи скопированы: ${trackTasks.length}`);
  };

  const handlePasteTrackTasks = (track: ITrack) => {
    if (clipboardTasks.length === 0) return;
    captureUndo('Вставка задач отменена');
    const pasted = clipboardTasks.map((task) => ({
      ...cloneTask(task),
      trackId: track.id,
    }));
    addTasks(pasted);
    showToast(`Задачи вставлены: ${pasted.length}`);
  };

  const handleRenameTrack = (trackId: string, name: string, color?: TrackColor, icon?: TrackIcon) => {
    captureUndo('Переименование трека отменено');
    renameTrack(trackId, name, color, icon);
  };

  const handleDuplicateTrack = (track: ITrack) => {
    captureUndo('Дублирование трека отменено');
    const index = tracks.findIndex((item) => item.id === track.id);
    const newTrackId = crypto.randomUUID();
    const suffix = markCopyOnDuplicate ? ' (копия)' : '';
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
    showToast('Трек продублирован');
  };

  const handleTrackSort = (trackId: string, sort: TrackSort) => {
    captureUndo('Сортировка задач отменена');
    sortTasksInTrack(trackId, sort);
  };

  const handleArchiveTrack = (trackId: string) => {
    captureUndo('Архивация трека отменена');
    archiveTrack(trackId);
    showToast('Трек архивирован');
  };

  const handleArchiveTasks = (trackId: string) => {
    captureUndo('Архивация задач отменена');
    archiveTasksFromTrack(trackId);
    showToast('Задачи архивированы');
  };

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
      if (!(event.metaKey || event.ctrlKey)) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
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
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!event.shiftKey || event.code !== 'KeyT') return;
      if (
        modalTask !== undefined ||
        isSettingsOpen ||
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
  }, [modalTask, isSettingsOpen, isTrackModalOpen, editingTrack]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!event.shiftKey || event.code !== 'KeyS') return;
      if (
        modalTask !== undefined ||
        isSettingsOpen ||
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
  }, [handleExportReserve, modalTask, isSettingsOpen, isTrackModalOpen, editingTrack]);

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
      if (event.code !== 'Slash') return;
      if (
        modalTask !== undefined ||
        isSettingsOpen ||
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
  }, [modalTask, isSettingsOpen, isTrackModalOpen, editingTrack]);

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
        searchValue={searchValue}
        status={status}
        onSearchChange={setSearchValue}
        onStatusChange={setStatus}
        onOpenSettings={() => setIsSettingsOpen(true)}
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
                <span className="track__new-label">Новый трек</span>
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
        onArchive={(id) => {
          handleArchiveTask(id);
          closeModal();
        }}
      />

      <SettingsModal
        open={isSettingsOpen}
        userName={userName}
        theme={theme}
        markCopyOnDuplicate={markCopyOnDuplicate}
        onThemeChange={onThemeChange}
        onMarkCopyOnDuplicateChange={handleMarkCopyOnDuplicateChange}
        onSave={onUpdateUser}
        onClose={closeSettings}
      />

      <TrackModal
        open={isTrackModalOpen}
        onClose={closeTrackModal}
        onSubmit={handleTrackCreate}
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
    {trackDrag && (
        <div
          ref={trackGhostRef}
          className="drag-ghost drag-ghost--track"
          style={{
            width: trackDrag.width,
            left: trackDrag.x - trackDrag.offsetX,
            top: trackDrag.y - trackDrag.offsetY,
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
