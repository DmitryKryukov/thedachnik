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
import { IconPlus } from '../../components/Icons';
import { useNow } from '../../hooks/useNow';
import { useTasks } from '../../hooks/useTasks';
import { useTracks } from '../../hooks/useTracks';
import { useTaskDrag } from '../../hooks/useTaskDrag';
import { useUndo } from '../../hooks/useUndo';
import { ITask, TaskDraft, TaskStatus } from '../../types/task';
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
  const { tracks, createTrack, renameTrack, deleteTrack, restoreTracks } =
    useTracks();
  const {
    tasks,
    createTask,
    updateTask,
    deleteTask,
    deleteTasksFromTrack,
    toggleTaskStatus,
    moveTask,
    reassignTasks,
    restoreTasks,
  } = useTasks(tracks);
  const { capture, undo } = useUndo();

  const undoStateRef = useRef({ tasks, tracks });
  undoStateRef.current = { tasks, tracks };

  const captureUndo = () => {
    capture({
      tasks: undoStateRef.current.tasks,
      tracks: undoStateRef.current.tracks,
    });
  };

  const handleMoveTask = (taskId: string, trackId: string, index?: number) => {
    captureUndo();
    moveTask(taskId, trackId, index);
  };

  const { drag, targetTrackId, ghostRef, startDrag, wasDragging } = useTaskDrag({
    onMoveTask: handleMoveTask,
  });

  const [searchValue, setSearchValue] = useState('');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [modalTask, setModalTask] = useState<ITask | null | undefined>(undefined);
  const [activeTrackId, setActiveTrackId] = useState<string | null>(null);
  const [isTrackModalOpen, setIsTrackModalOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [deleteTasksWithTrack, setDeleteTasksWithTrack] = useState<boolean>(() =>
    loadDeleteTasksWithTrack(),
  );

  const now = useNow(60_000);

  const filteredTasks = useMemo(() => {
    const query = searchValue.trim().toLowerCase();
    return tasks.filter((task) => {
      const searchMatches =
        !query ||
        task.title.toLowerCase().includes(query) ||
        task.description.toLowerCase().includes(query);
      const statusMatches = !status || task.status === status;
      return searchMatches && statusMatches;
    });
  }, [tasks, searchValue, status]);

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

  const handleModalSubmit = (draft: TaskDraft) => {
    if (modalTask === null) {
      captureUndo();
      createTask(draft, activeTrackId ?? tracks[0].id);
    } else if (modalTask) {
      captureUndo();
      updateTask(modalTask.id, draft);
    }
    closeModal();
  };

  const handleTrackCreate = (name: string) => {
    captureUndo();
    createTrack(name);
    closeTrackModal();
  };

  const handleDeleteTasksWithTrackChange = (next: boolean) => {
    setDeleteTasksWithTrack(next);
    saveDeleteTasksWithTrack(next);
  };

  const handleDeleteTask = (id: string) => {
    captureUndo();
    deleteTask(id);
  };

  const handleToggleTaskStatus = (id: string) => {
    captureUndo();
    toggleTaskStatus(id);
  };

  const handleRenameTrack = (trackId: string, name: string) => {
    captureUndo();
    renameTrack(trackId, name);
  };

  const handleDeleteTrack = (trackId: string) => {
    if (tracks.length <= 1) return;
    const fallbackTrack = tracks.find((track) => track.id !== trackId);
    if (!fallbackTrack) return;
    captureUndo();
    if (deleteTasksWithTrack) {
      deleteTasksFromTrack(trackId);
    } else {
      reassignTasks(trackId, fallbackTrack.id);
    }
    deleteTrack(trackId);
  };

  const handleUndo = useCallback(() => {
    const snapshot = undo();
    if (!snapshot) return;
    restoreTasks(snapshot.tasks);
    restoreTracks(snapshot.tracks);
  }, [undo, restoreTasks, restoreTracks]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (
        !(event.metaKey || event.ctrlKey) ||
        event.key.toLowerCase() !== 'z'
      ) {
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('input, textarea')) return;
      event.preventDefault();
      handleUndo();
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [handleUndo]);

  return (
    <>
      <Header
        searchValue={searchValue}
        status={status}
        userName={userName}
        onSearchChange={setSearchValue}
        onStatusChange={setStatus}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onLogout={onLogout}
      />

      <main className="main-content-wrapper">
        <div className="main-content">
          <div className="tracks-scroller">
            <div className="tracks">
              {tracks.map((track) => (
                <Track
                  key={track.id}
                  track={track}
                  tasks={tasksByTrack.get(track.id) ?? []}
                  now={now}
                  emptyMessage={emptyMessage}
                  isDropTarget={targetTrackId === track.id}
                  draggingTaskId={drag?.task.id ?? null}
                  canDelete={tracks.length > 1}
                  onAddTask={() => openNewTaskModal(track.id)}
                  onEdit={openEditTaskModal}
                  onDelete={handleDeleteTask}
                  onToggleStatus={handleToggleTaskStatus}
                  onCardPointerDown={startDrag}
                  onRename={handleRenameTrack}
                  onDeleteTrack={handleDeleteTrack}
                />
              ))}

              <button
                type="button"
                className="track track--new"
                onClick={() => setIsTrackModalOpen(true)}
              >
                <IconPlus className="track__new-icon" />
                Новый трек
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
    </>
  );
}
