import type { PointerEvent } from 'react';
import { ITrack } from '../../types/track';
import { ITask } from '../../types/task';
import { TaskList } from '../TaskList/TaskList';
import { IconPlus } from '../Icons';

interface TrackProps {
  track: ITrack;
  tasks: ITask[];
  now: Date;
  emptyMessage?: string;
  isDropTarget: boolean;
  draggingTaskId: string | null;
  onAddTask: () => void;
  onEdit: (task: ITask) => void;
  onDelete: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown: (event: PointerEvent<HTMLElement>, task: ITask) => void;
}

export function Track({
  track,
  tasks,
  now,
  emptyMessage,
  isDropTarget,
  draggingTaskId,
  onAddTask,
  onEdit,
  onDelete,
  onToggleStatus,
  onCardPointerDown,
}: TrackProps) {
  const className = ['track', isDropTarget ? 'track--drop' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <section className={className} data-track-id={track.id}>
      <h2 className="track__name">{track.name}</h2>

      <button
        type="button"
        className="button button--add-task"
        onClick={onAddTask}
      >
        Добавить задачу
        <IconPlus className="button__icon button__icon--right button__icon--plus" />
      </button>

      <TaskList
        tasks={tasks}
        now={now}
        emptyMessage={emptyMessage}
        draggingTaskId={draggingTaskId}
        onEdit={onEdit}
        onDelete={onDelete}
        onToggleStatus={onToggleStatus}
        onCardPointerDown={onCardPointerDown}
      />
    </section>
  );
}
