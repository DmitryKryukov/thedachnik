import type { MouseEvent as ReactMouseEvent, PointerEvent } from 'react';
import { ITrack, TrackSort } from '../../types/track';
import { ITask } from '../../types/task';
import { TaskList } from '../TaskList/TaskList';
import { IconDotsVertical, IconPlus20, IconPlusSmall } from '../Icons';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { usePopover } from '../../hooks/usePopover';

interface TrackProps {
  track: ITrack;
  tasks: ITask[];
  taskCount?: number;
  now: Date;
  emptyMessage?: string;
  isDropTarget: boolean;
  isDragSource?: boolean;
  draggingTaskId: string | null;
  taskDropTarget?: { taskId: string; isEnd: boolean } | null;
  dropGapClass?: string;
  onAddTask: () => void;
  onEdit: (task: ITask) => void;
  onDelete: (id: string) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  onHeaderPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onEditTrack: (track: ITrack) => void;
  onDuplicateTrack: (track: ITrack) => void;
  onSortTrack: (trackId: string, sort: TrackSort) => void;
  onArchiveTrack: (trackId: string) => void;
  onArchiveTasks: (trackId: string) => void;
}

export function Track({
  track,
  tasks,
  taskCount = 0,
  now,
  emptyMessage,
  isDropTarget,
  isDragSource = false,
  draggingTaskId,
  taskDropTarget = null,
  dropGapClass = '',
  onAddTask,
  onEdit,
  onDelete,
  onToggleStatus,
  onCardPointerDown,
  onHeaderPointerDown,
  onEditTrack,
  onDuplicateTrack,
  onSortTrack,
  onArchiveTrack,
  onArchiveTasks,
}: TrackProps) {
  const className = [
    'track',
    track.color ? `track--color-${track.color}` : '',
    isDropTarget ? 'track--drop' : '',
    isDragSource ? 'track--drag-source' : '',
    dropGapClass,
  ]
    .filter(Boolean)
    .join(' ');

  const TrackIcon = track.icon ? trackIconComponents[track.icon] : null;

  const handleHeaderClick = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.track-menu, .track-header__count')) return;
    onEditTrack(track);
  };

  const {
    isOpen,
    close,
    handleMouseEnter,
    handleMouseLeave,
    handleClick,
    rootRef,
  } = usePopover({ hoverDelayMs: 500, leaveDelayMs: 150 });

  return (
    <section className={className} data-track-id={track.id}>
      <header
        className="track__header"
        onPointerDown={onHeaderPointerDown}
        onClick={handleHeaderClick}
      >
        <div className="track__header-name">
          {TrackIcon && <TrackIcon className="track__icon" />}
          <h2 className="track__name">{track.name}</h2>
        </div>

        <div className="track__header-aside">
          <span className="track-header__count">{taskCount}</span>

          <div
            className="track-menu"
            ref={rootRef}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          >
            <button
              type="button"
              className="track-header__menu-btn"
              aria-label="Меню трека"
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={handleClick}
            >
              <IconDotsVertical />
            </button>

            {isOpen && (
              <>
                <div className="track-menu__bridge" aria-hidden="true" />
                <div className="track-menu__popover" role="menu">
                  <button
                    type="button"
                    className="track-menu__item"
                    onClick={() => {
                      close();
                      onAddTask();
                    }}
                  >
                    <span className="track-menu__item-label">Добавить задачу</span>
                    <IconPlusSmall className="track-menu__item-icon" />
                  </button>
                  <div className="track-menu__divider" aria-hidden="true" />
                  <button
                    type="button"
                    className="track-menu__item"
                    onClick={() => {
                      close();
                      onDuplicateTrack(track);
                    }}
                  >
                    <span className="track-menu__item-label">Дублировать трек</span>
                  </button>
                  <div className="track-menu__divider" aria-hidden="true" />
                  <div className="track-menu__subheader">Сортировать</div>
                  <button
                    type="button"
                    className="track-menu__item"
                    onClick={() => {
                      close();
                      onSortTrack(track.id, 'new');
                    }}
                  >
                    <span className="track-menu__item-label">Сначала новые</span>
                  </button>
                  <button
                    type="button"
                    className="track-menu__item"
                    onClick={() => {
                      close();
                      onSortTrack(track.id, 'old');
                    }}
                  >
                    <span className="track-menu__item-label">Сначала старые</span>
                  </button>
                  <button
                    type="button"
                    className="track-menu__item"
                    onClick={() => {
                      close();
                      onSortTrack(track.id, 'alpha');
                    }}
                  >
                    <span className="track-menu__item-label">По алфавиту</span>
                  </button>
                  <div className="track-menu__divider" aria-hidden="true" />
                  <button
                    type="button"
                    className="track-menu__item track-menu__item--danger"
                    onClick={() => {
                      close();
                      onArchiveTrack(track.id);
                    }}
                  >
                    <span className="track-menu__item-label">Архивировать трек</span>
                  </button>
                  <button
                    type="button"
                    className="track-menu__item track-menu__item--danger"
                    onClick={() => {
                      close();
                      onArchiveTasks(track.id);
                    }}
                  >
                    <span className="track-menu__item-label">Архивировать задачи</span>
                  </button>
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="track__header-divider" aria-hidden="true" />

      <TaskList
        tasks={tasks}
        now={now}
        emptyMessage={emptyMessage}
        draggingTaskId={draggingTaskId}
        taskDropTarget={taskDropTarget}
        onEdit={onEdit}
        onDelete={onDelete}
        onToggleStatus={onToggleStatus}
        onCardPointerDown={onCardPointerDown}
      />

      <div className="track__footer-divider" aria-hidden="true" />

      <button
        type="button"
        className="track__add-task"
        onClick={onAddTask}
      >
        <span className="track__add-task-label">Добавить задачу</span>
        <span className="track__add-task-aside">
          <span className="track__add-task-icon-btn">
            <IconPlus20 />
          </span>
        </span>
      </button>
    </section>
  );
}
