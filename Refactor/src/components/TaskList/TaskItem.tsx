import type { MouseEvent, PointerEvent } from 'react';
import { ITask, TaskStatus } from '../../types/task';
import { isBeforeNow, relativeTimeFormat } from '../../utils/date';
import { IconDeadline, IconDelete } from '../Icons';

interface TaskItemProps {
  task: ITask;
  now: Date;
  draggingTaskId?: string | null;
  dropGapClass?: string;
  onEdit: (task: ITask) => void;
  onDelete: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown?: (event: PointerEvent<HTMLElement>, task: ITask) => void;
}

export function TaskItem({
  task,
  now,
  draggingTaskId,
  dropGapClass = '',
  onEdit,
  onDelete,
  onToggleStatus,
  onCardPointerDown,
}: TaskItemProps) {
  const isClosed = task.status === TaskStatus.Closed;
  const isOverdue = Boolean(task.dueDate && !isBeforeNow(task.dueDate));
  const title = task.title || 'Без названия';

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
    >
      <div className="task-info">
        <h3 className="task__title">{title}</h3>

        {task.description && (
          <div className="task__description">{task.description}</div>
        )}

        <div className="task-date-wrapper">
          <div className="task__created-at">
            {relativeTimeFormat(task.createdAt, now)}
          </div>

          {task.dueDate && (
            <div className="task-due-date">
              <span className="task-due-date__text">
                {relativeTimeFormat(task.dueDate, now)}
              </span>
              <IconDeadline />
            </div>
          )}
        </div>
      </div>

      <div className="task-actions">
        <button
          type="button"
          className="button button--task-delete"
          aria-label="Удалить задачу"
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            onDelete(task.id);
          }}
        >
          <IconDelete className="button__icon" />
        </button>
      </div>

      <input
        className="checkbox"
        type="checkbox"
        checked={isClosed}
        aria-label="Отметить задачу выполненной"
        onChange={() => onToggleStatus(task.id)}
      />
    </li>
  );
}