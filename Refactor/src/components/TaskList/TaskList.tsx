import type { MouseEvent, PointerEvent } from 'react';
import { ITask } from '../../types/task';
import { EmptyState } from './EmptyState';
import { TaskItem } from './TaskItem';

interface TaskListProps {
  tasks: ITask[];
  now: Date;
  emptyMessage?: string;
  draggingTaskId?: string | null;
  taskDropTarget?: { taskId: string; isEnd: boolean } | null;
  onEdit: (task: ITask) => void;
  onDelete: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown?: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  onContextMenu?: (event: MouseEvent<HTMLElement>, task: ITask) => void;
}

export function TaskList({
  tasks,
  now,
  emptyMessage,
  draggingTaskId,
  taskDropTarget = null,
  onEdit,
  onDelete,
  onToggleStatus,
  onCardPointerDown,
  onContextMenu,
}: TaskListProps) {
  if (tasks.length === 0) {
    return <EmptyState message={emptyMessage} />;
  }

  const getDropGapClass = (taskId: string): string => {
    if (!taskDropTarget || taskDropTarget.taskId !== taskId) return '';
    return taskDropTarget.isEnd ? 'task--drop-gap-end' : 'task--drop-gap';
  };

  return (
    <div className="task-scroller">
      <ul className="task-wrapper">
        {tasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            now={now}
            draggingTaskId={draggingTaskId}
            dropGapClass={getDropGapClass(task.id)}
            onEdit={onEdit}
            onDelete={onDelete}
            onToggleStatus={onToggleStatus}
            onCardPointerDown={onCardPointerDown}
            onContextMenu={onContextMenu}
          />
        ))}
      </ul>
    </div>
  );
}