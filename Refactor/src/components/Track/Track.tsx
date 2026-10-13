import type { KeyboardEvent, PointerEvent } from 'react';
import { useState } from 'react';
import { ITrack } from '../../types/track';
import { ITask } from '../../types/task';
import { TaskList } from '../TaskList/TaskList';
import { IconDelete, IconPlus } from '../Icons';

interface TrackProps {
  track: ITrack;
  tasks: ITask[];
  now: Date;
  emptyMessage?: string;
  isDropTarget: boolean;
  draggingTaskId: string | null;
  canDelete: boolean;
  onAddTask: () => void;
  onEdit: (task: ITask) => void;
  onDelete: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  onRename: (trackId: string, name: string) => void;
  onDeleteTrack: (trackId: string) => void;
}

export function Track({
  track,
  tasks,
  now,
  emptyMessage,
  isDropTarget,
  draggingTaskId,
  canDelete,
  onAddTask,
  onEdit,
  onDelete,
  onToggleStatus,
  onCardPointerDown,
  onRename,
  onDeleteTrack,
}: TrackProps) {
  const [isRenaming, setIsRenaming] = useState(false);
  const [nameDraft, setNameDraft] = useState(track.name);

  const startRenaming = () => {
    setNameDraft(track.name);
    setIsRenaming(true);
  };

  const commitRenaming = () => {
    const nextName = nameDraft.trim();
    if (nextName && nextName !== track.name) {
      onRename(track.id, nextName);
    }
    setIsRenaming(false);
  };

  const handleNameKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') {
      event.preventDefault();
      commitRenaming();
    }
    if (event.key === 'Escape') {
      setIsRenaming(false);
    }
  };

  const className = ['track', isDropTarget ? 'track--drop' : '']
    .filter(Boolean)
    .join(' ');

  return (
    <section className={className} data-track-id={track.id}>
      <header className="track__header">
        {isRenaming ? (
          <input
            className="track__name-input"
            value={nameDraft}
            autoFocus
            autoComplete="off"
            onChange={(event) => setNameDraft(event.target.value)}
            onBlur={commitRenaming}
            onKeyDown={handleNameKeyDown}
            onFocus={(event) => event.target.select()}
          />
        ) : (
          <h2
            className="track__name"
            title="Переименовать"
            onClick={startRenaming}
          >
            {track.name}
          </h2>
        )}

        {canDelete && (
          <button
            type="button"
            className="track__delete"
            aria-label="Удалить трек"
            title="Удалить трек"
            onClick={() => onDeleteTrack(track.id)}
          >
            <IconDelete />
          </button>
        )}
      </header>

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
