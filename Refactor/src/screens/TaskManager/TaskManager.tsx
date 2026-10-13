import { useMemo, useState } from 'react';
import { Header } from '../../components/Header/Header';
import { TaskList } from '../../components/TaskList/TaskList';
import { TaskModal } from '../../components/Modals/TaskModal';
import { SettingsModal } from '../../components/Modals/SettingsModal';
import { IconPlus } from '../../components/Icons';
import { useNow } from '../../hooks/useNow';
import { useTasks } from '../../hooks/useTasks';
import { ITask, TaskDraft, TaskStatus } from '../../types/task';
import { ThemeMode } from '../../types/theme';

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
  const { tasks, createTask, updateTask, deleteTask, toggleTaskStatus } =
    useTasks();

  const [searchValue, setSearchValue] = useState('');
  const [status, setStatus] = useState<TaskStatus | ''>('');
  const [modalTask, setModalTask] = useState<ITask | null | undefined>(undefined);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);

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

  const isFiltering = Boolean(searchValue.trim()) || Boolean(status);
  const emptyMessage = isFiltering ? 'Ничего не нашлось' : 'Нет задач';

  const openNewTaskModal = () => setModalTask(null);
  const openEditTaskModal = (task: ITask) => setModalTask(task);
  const closeModal = () => setModalTask(undefined);
  const closeSettings = () => setIsSettingsOpen(false);

  const handleModalSubmit = (draft: TaskDraft) => {
    if (modalTask === null) {
      createTask(draft);
    } else if (modalTask) {
      updateTask(modalTask.id, draft);
    }
    closeModal();
  };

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
          <button
            type="button"
            className="button button--add-task"
            onClick={openNewTaskModal}
          >
            Добавить задачу
            <IconPlus className="button__icon button__icon--right button__icon--plus" />
          </button>

          <TaskList
            tasks={filteredTasks}
            now={now}
            emptyMessage={emptyMessage}
            onEdit={openEditTaskModal}
            onDelete={deleteTask}
            onToggleStatus={toggleTaskStatus}
          />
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
        onThemeChange={onThemeChange}
        onSave={onUpdateUser}
        onClose={closeSettings}
      />
    </>
  );
}