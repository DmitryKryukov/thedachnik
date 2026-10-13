import { ITask } from '../../types/task';
import { EmptyState } from './EmptyState';
import { TaskItem } from './TaskItem';

interface TaskListProps {
  tasks: ITask[];
  now: Date;
  emptyMessage?: string;
  onEdit: (task: ITask) => void;
  onDelete: (id: string) => void;
  onToggleStatus: (id: string) => void;
}

export function TaskList({
  tasks,
  now,
  emptyMessage,
  onEdit,
  onDelete,
  onToggleStatus,
}: TaskListProps) {
  if (tasks.length === 0) {
    return <EmptyState message={emptyMessage} />;
  }

  return (
    <ul className="task-wrapper">
      {tasks.map((task) => (
        <TaskItem
          key={task.id}
          task={task}
          now={now}
          onEdit={onEdit}
          onDelete={onDelete}
          onToggleStatus={onToggleStatus}
        />
      ))}
    </ul>
  );
}