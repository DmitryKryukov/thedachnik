import type { MouseEvent as ReactMouseEvent, PointerEvent } from 'react';
import { ITrack, TrackSort } from '../../types/track';
import { ITask } from '../../types/task';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';
import { ColumnShell } from '../Column/ColumnShell';
import type { ScopeMenuPlanning } from './TrackScopeMenu';
import { ColumnMenu } from '../Column/ColumnMenu';
import type { MoveTasks } from '../TaskList/SectionMoveMenu';
import { useColumnMenu } from '../../hooks/useColumnMenu';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { TrackMenu } from './TrackMenu';

interface TrackProps {
  track: ITrack;
  tasks: ITask[];
  /** Сущности тегов для иконок чипов в карточках. */
  tags?: ITag[];
  /** Сущности типов для чипа типа в карточках. */
  types?: IType[];
  /** Сущности исполнителей для бейджей в карточках. */
  assignees?: IAssignee[];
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
  onExportColumn: (track: ITrack) => void;
  onCutTrackTasks: (track: ITrack) => void;
  onCopyTrackTasks: (track: ITrack) => void;
  onPasteTrackTasks: (track: ITrack) => void;
  onSortTrack: (trackId: string, sort: TrackSort) => void;
  onArchiveTrack: (trackId: string) => void;
  onArchiveTasks: (trackId: string) => void;
  canPaste?: boolean;
  /** Каскад «Перенести задачи»: список колонок-целей для текущего трека. */
  moveTasks?: MoveTasks;
  scopePlanning?: ScopeMenuPlanning;
}

export function Track({
  track,
  tasks,
  tags,
  types,
  assignees,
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
  onExportColumn,
  onCutTrackTasks,
  onCopyTrackTasks,
  onPasteTrackTasks,
  onSortTrack,
  onArchiveTrack,
  onArchiveTasks,
  canPaste = true,
  moveTasks,
  scopePlanning,
}: TrackProps) {
  const menu = useColumnMenu();
  const className = [
    'track',
    track.color ? `track--color-${track.color}` : '',
    isDropTarget ? 'track--drop' : '',
    isDragSource ? 'track--drag-source' : '',
    dropGapClass,
  ].filter(Boolean).join(' ');
  const TrackIcon = track.icon ? trackIconComponents[track.icon] : null;

  const handleHeaderClick = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.track-menu, .track-header__count')) return;
    onEditTrack(track);
  };
  const handleTrackContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.track-menu, .track-header__count, .track__add-task, .task')) return;
    menu.openContextMenu(event);
  };

  return (
    <ColumnShell
      className={className}
      trackId={track.id}
      title={track.name}
      icon={TrackIcon && <TrackIcon className="track__icon icon-24" />}
      taskCount={taskCount}
      headerProps={{ onPointerDown: onHeaderPointerDown, onClick: handleHeaderClick }}
      onColumnContextMenu={handleTrackContextMenu}
      tasks={tasks}
      tags={tags}
      types={types}
      assignees={assignees}
      emptyMessage={emptyMessage}
      draggingTaskId={draggingTaskId}
      taskDropTarget={taskDropTarget}
      onEdit={onEdit}
      onToggleStatus={onToggleStatus}
      onCardPointerDown={onCardPointerDown}
      onContextMenu={onTaskContextMenu}
      onAddTask={onAddTask}
      menu={(
        <ColumnMenu controller={menu} onSort={(sort) => onSortTrack(track.id, sort)} editTasks={{
          canPaste: canPaste,
          isEmpty: tasks.length === 0,
          onCut: () => onCutTrackTasks(track),
          onCopy: () => onCopyTrackTasks(track),
          onPaste: () => onPasteTrackTasks(track),
        }} moveTasks={moveTasks} scopePlanning={scopePlanning}>
          <TrackMenu
            track={track}
            taskCount={tasks.length}
            onClose={menu.close}
            onOpenSort={menu.openSortMenu}
            onOpenEditTasks={menu.openEditMenu}
            onOpenMoveTasks={menu.openMoveMenu}
            onAddTask={onAddTask}
            onEditTrack={onEditTrack}
            onDuplicateTrack={onDuplicateTrack}
            onExportColumn={onExportColumn}
            onArchiveTrack={onArchiveTrack}
            onArchiveTasks={onArchiveTasks}
          />
        </ColumnMenu>
      )}
    />
  );
}
