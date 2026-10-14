import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Header } from '../../components/Header/Header';
import { Track } from '../../components/Track/Track';
import { TaskModal } from '../../components/Modals/TaskModal';
import { SettingsModal } from '../../components/Modals/SettingsModal';
import { TrackModal } from '../../components/Modals/TrackModal';
import { TrackEditModal } from '../../components/Modals/TrackEditModal';
import { IconTrackAdd } from '../../components/Icons';
import { useNow } from '../../hooks/useNow';
import { useTasks } from '../../hooks/useTasks';
import { useTracks } from '../../hooks/useTracks';
import { useTaskDrag } from '../../hooks/useTaskDrag';
import { useTrackDrag } from '../../hooks/useTrackDrag';
import { useUndo } from '../../hooks/useUndo';
import { useToast } from '../../components/Toast/ToastContext';
import { ITask, TaskDraft, TaskStatus } from '../../types/task';
import { ITrack, TrackColor, TrackIcon, TrackSort } from '../../types/track';
import { ThemeMode } from '../../types/theme';
import {
  loadDeleteTasksWithTrack,
  saveDeleteTasksWithTrack,
} from '../../utils/settingsStorage';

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
    deleteTrack,
    insertTrack,
    archiveTrack,
    moveTrack,
    restoreTracks,
  } = useTracks();
  const {
    tasks,
    createTask,
    updateTask,
    deleteTask,
    deleteTasksFromTrack,
    addTasks,
    archiveTasksFromTrack,
    sortTasksInTrack,
    toggleTaskStatus,
    moveTask,
    reassignTasks,
    restoreTasks,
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

  const handleMoveTask = (taskId: string, trackId: string, index?: number) => {
    captureUndo('Перенос задачи отменён');
    moveTask(taskId, trackId, index);
  };

  const handleMoveTrack = (trackId: string, targetIndex: number) => {
    captureUndo('Перенос трека отменён');
    moveTrack(trackId, targetIndex);
  };

  const { drag, targetTrackId, dropTarget, ghostRef, startDrag, wasDragging } =
    useTaskDrag({
      onMoveTask: handleMoveTask,
    });

  const {
    drag: trackDrag,
    ghostRef: trackGhostRef,
    startTrackDrag,
    wasDragging: wasTrackDragging,
    targetIndex: trackDropIndex,
  } = useTrackDrag({
    onMoveTrack: handleMoveTrack,
  });

  const [searchValue, setSearchValue] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [modalTask, setModalTask] = useState<ITask | null | undefined>(undefined);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [editingTrack, setEditingTrack] = useState<ITrack | null>(null);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [deleteTasksWithTrack, setDeleteTasksWithTrack] = useState<boolean>(() =>
    loadDeleteTasksWithTrack(),
  );

  const now = useNow(60_000);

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
    setModalTask(null);
  };
  const openEditTaskModal = (task: ITask) => {
    if (wasDragging()) return;
    setModalTask(task);
  };
  const closeModal = () => setModalTask(undefined);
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

  const handleDeleteTasksWithTrackChange = (next: boolean) => {
    setDeleteTasksWithTrack(next);
    saveDeleteTasksWithTrack(next);
  };

  const handleDeleteTask = (id: string) => {
    captureUndo('Удаление задачи отменено');
    deleteTask(id);
    showToast('Задача удалена');
  };

  const handleToggleTaskStatus = (id: string) => {
    captureUndo('Изменение статуса задачи отменено');
    toggleTaskStatus(id);
  };

  const handleRenameTrack = (trackId: string, name: string, color?: TrackColor, icon?: TrackIcon) => {
    captureUndo('Переименование трека отменено');
    renameTrack(trackId, name, color, icon);
  };

  const handleDeleteTrack = (trackId: string) => {
    captureUndo('Удаление трека отменено');
    const fallbackTrack = tracks.find((track) => track.id !== trackId);
    if (fallbackTrack) {
      if (deleteTasksWithTrack) {
        deleteTasksFromTrack(trackId);
      } else {
        reassignTasks(trackId, fallbackTrack.id);
      }
    } else {
      deleteTasksFromTrack(trackId);
    }
    deleteTrack(trackId);
    showToast('Трек удалён');
  };

  const handleDuplicateTrack = (track: ITrack) => {
    captureUndo('Дублирование трека отменено');
    const index = tracks.findIndex((item) => item.id === track.id);
    const newTrackId = crypto.randomUUID();
    const newTrack: ITrack = {
      id: newTrackId,
      name: `${track.name} (копия)`,
      ...(track.color ? { color: track.color } : {}),
      ...(track.icon ? { icon: track.icon } : {}),
    };
    const newTasks: ITask[] = tasks
      .filter((task) => task.trackId === track.id && !task.archived)
      .map((task) => ({ ...task, id: crypto.randomUUID(), trackId: newTrackId }));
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
      const key = event.key.toLowerCase();
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      if (event.shiftKey && key === 'z') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (key === 'y') {
        event.preventDefault();
        handleRedo();
        return;
      }
      if (!event.shiftKey && key === 'z') {
        event.preventDefault();
        handleUndo();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo, handleRedo]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (!event.shiftKey || event.key.toLowerCase() !== 't') return;
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      event.preventDefault();
      setIsTrackModalOpen(true);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, []);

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

  const getTrackDropGapClass = (track: ITrack): string => {
    if (!trackDrag || trackDropIndex == null) return '';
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
        searchInputRef={searchInputRef}
      />

      <main className="main-content-wrapper">
        <div className="main-content">
          <div className="tracks-scroller">
            <div className="tracks">
              {activeTracks.map((track) => {
                return (
                  <Track
                    key={track.id}
                    track={track}
                    tasks={tasksByTrack.get(track.id) ?? []}
                    taskCount={totalTasksByTrack.get(track.id) ?? 0}
                    now={now}
                    emptyMessage={emptyMessage}
                    isDropTarget={targetTrackId === track.id}
                    isDragSource={trackDrag?.track.id === track.id}
                    draggingTaskId={drag?.task.id ?? null}
                    taskDropTarget={targetTrackId === track.id ? dropTarget : null}
                    dropGapClass={getTrackDropGapClass(track)}
                    onAddTask={() => openNewTaskModal(track.id)}
                    onEdit={openEditTaskModal}
                    onDelete={handleDeleteTask}
                    onToggleStatus={handleToggleTaskStatus}
                    onCardPointerDown={startDrag}
                    onHeaderPointerDown={(event) => startTrackDrag(event, track)}
                    onEditTrack={openTrackEditModal}
                    onDuplicateTrack={handleDuplicateTrack}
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
                <IconTrackAdd className="track__new-icon" />
              </button>
            </div>
          </div>
        </div>
      </main>

      <TaskModal
        open={modalTask !== undefined}
        task={modalTask ?? null}
        onClose={closeModal}
        onSubmit={handleModalSubmit}
      />

      <SettingsModal
        open={isSettingsOpen}
        userName={userName}
        theme={theme}
        deleteTasksWithTrack={deleteTasksWithTrack}
        onThemeChange={onThemeChange}
        onDeleteTasksWithTrackChange={handleDeleteTasksWithTrackChange}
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
        onDelete={handleDeleteTrack}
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
          <div className="task">
            <div className="task-info">
              <h3 className="task__title">{drag.task.title || 'Без названия'}</h3>
              {drag.task.description && (
                <div className="task__description">{drag.task.description}</div>
              )}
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
            now={now}
            emptyMessage={emptyMessage}
            isDropTarget={false}
            isDragSource={false}
            draggingTaskId={null}
            onAddTask={() => {}}
            onEdit={() => {}}
            onDelete={() => {}}
            onToggleStatus={() => {}}
            onCardPointerDown={() => {}}
            onHeaderPointerDown={() => {}}
            onEditTrack={() => {}}
            onDuplicateTrack={() => {}}
            onSortTrack={() => {}}
            onArchiveTrack={() => {}}
            onArchiveTasks={() => {}}
          />
        </div>
      )}
    </>
  );
}
