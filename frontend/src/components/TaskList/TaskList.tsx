import type { MouseEvent, PointerEvent } from 'react';
import { ITask } from '../../types/task';
import { EmptyState } from './EmptyState';
import { TaskItem } from './TaskItem';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';

interface TaskListProps {
  tasks: ITask[];
  /** Track metadata is supplied only for alternative cuts. */
  tracks?: ITrack[];
  /** Сущности тегов: иконки чипов в карточках задачи. */
  tags?: ITag[];
  /** Сущности типов: иконка чипа типа в карточке задачи. */
  types?: IType[];
  /** Сущности исполнителей: бейджи в карточках задачи. */
  assignees?: IAssignee[];
  emptyMessage?: string;
  draggingTaskId?: string | null;
  taskDropTarget?: { taskId: string; isEnd: boolean } | null;
  onEdit: (task: ITask) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown?: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  onContextMenu?: (event: MouseEvent<HTMLElement>, task: ITask) => void;
}

export function TaskList({
  tasks,
  tracks,
  tags,
  types,
  assignees,
  emptyMessage,
  draggingTaskId,
  taskDropTarget = null,
  onEdit,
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
            track={tracks?.find((track) => track.id === task.trackId)}
            tags={tags}
            types={types}
            assignees={assignees}
            draggingTaskId={draggingTaskId}
            dropGapClass={getDropGapClass(task.id)}
            onEdit={onEdit}
            onToggleStatus={onToggleStatus}
            onCardPointerDown={onCardPointerDown}
            onContextMenu={onContextMenu}
          />
        ))}
      </ul>
    </div>
  );
}
