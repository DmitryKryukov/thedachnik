import type { MouseEvent, PointerEvent } from 'react';
import { ITask } from '../../types/task';
import { TaskCard } from './TaskCard';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';

interface TaskItemProps {
  task: ITask;
  track?: ITrack;
  /** Сущности тегов: иконки чипов в карточке. */
  tags?: ITag[];
  /** Сущности типов: иконка чипа типа в карточке. */
  types?: IType[];
  /** Сущности исполнителей: бейджи карточки. */
  assignees?: IAssignee[];
  draggingTaskId?: string | null;
  dropGapClass?: string;
  onEdit: (task: ITask) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown?: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  onContextMenu?: (event: MouseEvent<HTMLElement>, task: ITask) => void;
}

export function TaskItem({
  task,
  track,
  tags,
  types,
  assignees,
  draggingTaskId,
  dropGapClass = '',
  onEdit,
  onToggleStatus,
  onCardPointerDown,
  onContextMenu,
}: TaskItemProps) {
  const taskClassNames = [
    'task',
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
      <TaskCard task={task} track={track} tags={tags} types={types} assignees={assignees} onToggleStatus={onToggleStatus} />
    </li>
  );
}
