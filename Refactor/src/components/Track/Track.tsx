import { useEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, PointerEvent } from 'react';
import { ITrack, TrackSort } from '../../types/track';
import { ITask } from '../../types/task';
import { TaskList } from '../TaskList/TaskList';
import {
  IconChevronRight,
  IconDotsVertical,
  IconPencilFill,
  IconPlus,
  IconPlusBold,
} from '../Icons';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { usePopover } from '../../hooks/usePopover';
import { useSmartAnchor, AnchorRect } from '../../hooks/useSmartAnchor';
import { useTranslation } from '../../i18n/LangContext';

interface TrackProps {
  track: ITrack;
  tasks: ITask[];
  taskCount?: number;
  emptyMessage?: string;
  isDropTarget: boolean;
  isDragSource?: boolean;
  draggingTaskId: string | null;
  taskDropTarget?: { taskId: string; isEnd: boolean } | null;
  dropGapClass?: string;
  onAddTask: () => void;
  onEdit: (task: ITask) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  onTaskContextMenu: (event: ReactMouseEvent<HTMLElement>, task: ITask) => void;
  onHeaderPointerDown: (event: PointerEvent<HTMLElement>) => void;
  onEditTrack: (track: ITrack) => void;
  onDuplicateTrack: (track: ITrack) => void;
  onCutTrackTasks: (track: ITrack) => void;
  onCopyTrackTasks: (track: ITrack) => void;
  onPasteTrackTasks: (track: ITrack) => void;
  onSortTrack: (trackId: string, sort: TrackSort) => void;
  onArchiveTrack: (trackId: string) => void;
  onArchiveTasks: (trackId: string) => void;
  canPaste?: boolean;
}

export function Track({
  track,
  tasks,
  taskCount = 0,
  emptyMessage,
  isDropTarget,
  isDragSource = false,
  draggingTaskId,
  taskDropTarget = null,
  dropGapClass = '',
  onAddTask,
  onEdit,
  onToggleStatus,
  onCardPointerDown,
  onTaskContextMenu,
  onHeaderPointerDown,
  onEditTrack,
  onDuplicateTrack,
  onCutTrackTasks,
  onCopyTrackTasks,
  onPasteTrackTasks,
  onSortTrack,
  onArchiveTrack,
  onArchiveTasks,
  canPaste = true,
}: TrackProps) {
  const { t } = useTranslation();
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
    open,
    close,
    handleMouseEnter,
    handleMouseLeave,
    handleClick,
    rootRef,
  } = usePopover({ hoverDelayMs: 500, leaveDelayMs: 150 });

  const [contextMenu, setContextMenu] = useState<{ x: number; y: number } | null>(null);

  const trackMenuTriggerRef = useRef<HTMLButtonElement>(null);
  const { targetRef: trackMenuRef, style: trackMenuStyle } = useSmartAnchor({
    anchor: isOpen
      ? trackMenuTriggerRef.current?.getBoundingClientRect() ?? {
          top: 0,
          left: 0,
          bottom: 0,
          right: 0,
        }
      : { top: 0, left: 0, bottom: 0, right: 0 },
    placement: { side: 'bottom', align: 'end' },
    offset: 6,
  });

  const [sortMenu, setSortMenu] = useState<{ anchor: AnchorRect } | null>(null);
  const sortTimerRef = useRef<number | undefined>(undefined);

  const openSortMenu = (anchor: AnchorRect) => {
    window.clearTimeout(sortTimerRef.current);
    setSortMenu({ anchor });
  };
  const scheduleCloseSortMenu = () => {
    window.clearTimeout(sortTimerRef.current);
    sortTimerRef.current = window.setTimeout(() => setSortMenu(null), 150);
  };
  const cancelSortClose = () => window.clearTimeout(sortTimerRef.current);

  const { targetRef: sortMenuRef, style: sortMenuStyle, side: sortMenuSide } =
    useSmartAnchor({
      anchor: sortMenu?.anchor ?? { top: 0, left: 0, bottom: 0, right: 0 },
      placement: { side: 'right', align: 'start' },
      offset: 6,
    });

  useEffect(() => {
    if (!isOpen && !contextMenu) setSortMenu(null);
  }, [isOpen, contextMenu]);

  useEffect(() => () => window.clearTimeout(sortTimerRef.current), []);

  const applySort = (sort: TrackSort) => {
    onSortTrack(track.id, sort);
    setSortMenu(null);
    close();
    closeContextMenu();
  };

  const handleSortHoverEnter = (event: ReactMouseEvent<HTMLElement>) => {
    cancelSortClose();
    openSortMenu(event.currentTarget.getBoundingClientRect());
  };
  const handleSortHoverEnterMenu = () => {
    cancelSortClose();
    if (isOpen) open();
  };
  const handleSortHoverLeaveMenu = () => scheduleCloseSortMenu();

  const handleTrackContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (
      target.closest(
        '.track-menu, .track-header__count, .track__add-task, .task',
      )
    ) {
      return;
    }
    event.preventDefault();
    setContextMenu({ x: event.clientX, y: event.clientY });
  };

  const closeContextMenu = () => setContextMenu(null);

  const anchorRect =
    contextMenu !== null
      ? {
          top: contextMenu.y,
          left: contextMenu.x,
          bottom: contextMenu.y,
          right: contextMenu.x,
        }
      : null;

  const { targetRef: contextMenuRef, style: contextMenuStyle } = useSmartAnchor({
    anchor: anchorRect ?? { top: 0, left: 0, bottom: 0, right: 0 },
    placement: { side: 'bottom', align: 'start' },
    offset: 0,
  });

  useEffect(() => {
    if (!contextMenu) return;
    const handlePointerDown = () => closeContextMenu();
    const handleScroll = () => closeContextMenu();
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') closeContextMenu();
    };
    document.addEventListener('pointerdown', handlePointerDown);
    document.addEventListener('scroll', handleScroll, true);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('pointerdown', handlePointerDown);
      document.removeEventListener('scroll', handleScroll, true);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [contextMenu]);

  const stopContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    event.stopPropagation();
    event.preventDefault();
  };

  const renderMenuItems = (
    onClose: () => void,
    onPointerDown?: (event: ReactMouseEvent<HTMLElement>) => void,
  ) => {
    const isEmpty = tasks.length === 0;
    return (
      <>
        <button
          type="button"
          className="track-menu__item"
          onPointerDown={onPointerDown}
          onClick={() => {
            onClose();
            onAddTask();
          }}
        >
          <span className="track-menu__item-label">{t('track.addTask')}</span>
          <IconPlusBold className="track-menu__item-icon icon-16" />
        </button>
        <div className="track-menu__divider" aria-hidden="true" />
        {!isEmpty && (
          <>
            <button
              type="button"
              className="track-menu__item"
              onPointerDown={onPointerDown}
              onClick={() => {
                onClose();
                onCutTrackTasks(track);
              }}
            >
              <span className="track-menu__item-label">{t('track.cutTasks')}</span>
            </button>
            <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
            <button
              type="button"
              className="track-menu__item"
              onPointerDown={onPointerDown}
              onClick={() => {
                onClose();
                onCopyTrackTasks(track);
              }}
            >
              <span className="track-menu__item-label">{t('track.copyTasks')}</span>
            </button>
            <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          </>
        )}
        <button
          type="button"
          className="track-menu__item"
          onPointerDown={onPointerDown}
          onClick={() => {
            onClose();
            onPasteTrackTasks(track);
          }}
          disabled={!canPaste}
        >
          <span className="track-menu__item-label">{t('track.pasteTasks')}</span>
        </button>
        <div className="track-menu__divider" aria-hidden="true" />
        <button
          type="button"
          className="track-menu__item"
          onPointerDown={onPointerDown}
          onClick={() => {
            onClose();
            onEditTrack(track);
          }}
        >
          <span className="track-menu__item-label">{t('track.editTrack')}</span>
          <IconPencilFill className="track-menu__item-icon icon-16" />
        </button>
        <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
        <button
          type="button"
          className="track-menu__item"
          onPointerDown={onPointerDown}
          onClick={() => {
            onClose();
            onDuplicateTrack(track);
          }}
        >
          <span className="track-menu__item-label">{t('track.duplicateTrack')}</span>
        </button>
        {isEmpty ? (
          <>
            <div className="track-menu__divider" aria-hidden="true" />
            <button
              type="button"
              className="track-menu__item track-menu__item--danger"
              onPointerDown={onPointerDown}
              onClick={() => {
                onClose();
                onArchiveTrack(track.id);
              }}
            >
              <span className="track-menu__item-label">{t('track.archiveTrack')}</span>
            </button>
          </>
        ) : (
          <>
            {tasks.length > 1 && (
              <>
                <div className="track-menu__divider" aria-hidden="true" />
                <button
                  type="button"
                  className="track-menu__item"
                  onPointerDown={onPointerDown}
                  onMouseEnter={handleSortHoverEnter}
                  onMouseLeave={scheduleCloseSortMenu}
                  onClick={handleSortHoverEnter}
                >
                  <span className="track-menu__item-label">{t('track.sort')}</span>
                  <IconChevronRight className="track-menu__item-icon icon-16" />
                </button>
              </>
            )}
            <div className="track-menu__divider" aria-hidden="true" />
            <button
              type="button"
              className="track-menu__item track-menu__item--danger"
              onPointerDown={onPointerDown}
              onClick={() => {
                onClose();
                onArchiveTrack(track.id);
              }}
            >
              <span className="track-menu__item-label">{t('track.archiveTrack')}</span>
            </button>
            <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
            <button
              type="button"
              className="track-menu__item track-menu__item--danger"
              onPointerDown={onPointerDown}
              onClick={() => {
                onClose();
                onArchiveTasks(track.id);
              }}
            >
              <span className="track-menu__item-label">{t('track.archiveTasks')}</span>
            </button>
          </>
        )}
      </>
    );
  };

  return (
    <section
      className={className}
      data-track-id={track.id}
      onContextMenu={handleTrackContextMenu}
    >
      <header
        className="track__header"
        onPointerDown={onHeaderPointerDown}
        onClick={handleHeaderClick}
      >
        <div className="track__header-name">
          {TrackIcon && <TrackIcon className="track__icon icon-24" />}
          <h2 className="track__name">{track.name}</h2>
        </div>

        <div className="track__header-aside">
          {taskCount > 0 && (
            <span className="track-header__count">{taskCount}</span>
          )}

          <div
            className="track-menu"
            ref={rootRef}
            onMouseEnter={handleMouseEnter}
            onMouseLeave={handleMouseLeave}
          >
            <button
              ref={trackMenuTriggerRef}
              type="button"
              className="track-header__menu-btn"
              aria-label={t('track.menuAria')}
              aria-haspopup="menu"
              aria-expanded={isOpen}
              onClick={handleClick}
            >
              <IconDotsVertical className="icon-16" />
            </button>

            {isOpen && (
              <>
                <div className="track-menu__bridge" aria-hidden="true" />
                <div
                  ref={trackMenuRef}
                  className="track-menu__popover"
                  role="menu"
                  style={
                    trackMenuStyle
                      ? { left: trackMenuStyle.left, top: trackMenuStyle.top }
                      : undefined
                  }
                >
                  {renderMenuItems(close)}
                </div>
              </>
            )}
          </div>
        </div>
      </header>

      <div className="track__header-divider" aria-hidden="true" />

      <TaskList
        tasks={tasks}
        emptyMessage={emptyMessage}
        draggingTaskId={draggingTaskId}
        taskDropTarget={taskDropTarget}
        onEdit={onEdit}
        onToggleStatus={onToggleStatus}
        onCardPointerDown={onCardPointerDown}
        onContextMenu={onTaskContextMenu}
      />

      <div className="track__footer-divider" aria-hidden="true" />

      <button
        type="button"
        className="track__add-task"
        onClick={onAddTask}
      >
        <span className="track__add-task-label">{t('track.addTask')}</span>
        <span className="track__add-task-aside">
          <span className="track__add-task-icon-btn">
            <IconPlus className="icon-20" />
          </span>
        </span>
      </button>

      {contextMenu && (
        <div
          ref={contextMenuRef}
          className="track-context-menu"
          role="menu"
          style={
            contextMenuStyle
              ? { left: contextMenuStyle.left, top: contextMenuStyle.top }
              : { left: -9999, top: -9999 }
          }
          onClick={stopContextMenu}
          onContextMenu={stopContextMenu}
        >
          {renderMenuItems(closeContextMenu, stopContextMenu)}
        </div>
      )}
    {sortMenu && (
        <div
          ref={sortMenuRef}
          className="track-sort-menu"
          role="menu"
          style={
            sortMenuStyle
              ? { left: sortMenuStyle.left, top: sortMenuStyle.top }
              : { left: -9999, top: -9999 }
          }
          onMouseEnter={handleSortHoverEnterMenu}
          onMouseLeave={handleSortHoverLeaveMenu}
          onMouseDown={(event) => event.stopPropagation()}
          onPointerDown={(event) => event.stopPropagation()}
          onClick={(event) => event.stopPropagation()}
          onContextMenu={(event) => {
            event.preventDefault();
            event.stopPropagation();
          }}
        >
          <div
            className={`track-sort-menu__bridge track-sort-menu__bridge--${sortMenuSide}`}
            aria-hidden="true"
          />
          <div className="track-sort-menu__box">
            <button
              type="button"
              className="track-menu__item"
              onClick={() => applySort('new')}
            >
              <span className="track-menu__item-label">{t('sort.newest')}</span>
            </button>
            <button
              type="button"
              className="track-menu__item"
              onClick={() => applySort('old')}
            >
              <span className="track-menu__item-label">{t('sort.oldest')}</span>
            </button>
            <button
              type="button"
              className="track-menu__item"
              onClick={() => applySort('alpha')}
            >
              <span className="track-menu__item-label">{t('sort.alpha')}</span>
            </button>
            <button
              type="button"
              className="track-menu__item"
              onClick={() => applySort('assignee')}
            >
              <span className="track-menu__item-label">{t('sort.assignee')}</span>
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
