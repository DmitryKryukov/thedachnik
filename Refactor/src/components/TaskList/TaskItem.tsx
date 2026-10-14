import type { MouseEvent, PointerEvent } from 'react';
import { ITask } from '../../types/task';
import { isBeforeNow } from '../../utils/date';
import { TaskCard } from './TaskCard';

interface TaskItemProps {
  task: ITask;
  now: Date;
  draggingTaskId?: string | null;
  dropGapClass?: string;
  onEdit: (task: ITask) => void;
  onDelete: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown?: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  onContextMenu?: (event: MouseEvent<HTMLElement>, task: ITask) => void;
}

export function TaskItem({
  task,
  now,
  draggingTaskId,
  dropGapClass = '',
  onEdit,
  onToggleStatus,
  onCardPointerDown,
  onContextMenu,
}: TaskItemProps) {
  const isOverdue = Boolean(task.dueDate && !isBeforeNow(task.dueDate));
  const taskClassNames = [
    'task',
    isOverdue ? 'task--overdue' : '',
    task.id === draggingTaskId ? 'task--drag-source' : '',
    dropGapClass,
  ]
    .filter(Boolean)
    .join(' ');

  const handleTaskClick = (event: MouseEvent) => {
    const target = event.target as HTMLElement;
    const isAction = target.closest('button, input');
    if (!isAction) {
      onEdit(task);
    }
  };

  return (
    <li
      className={taskClassNames}
      data-task-id={task.id}
      onClick={handleTaskClick}
      onPointerDown={(event) => onCardPointerDown?.(event, task)}
      onContextMenu={(event) => onContextMenu?.(event, task)}
    >
      <TaskCard task={task} now={now} onToggleStatus={onToggleStatus} />
    </li>
  );
}