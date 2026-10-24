import type { ComponentProps } from 'react';
import type { BoardState } from '../../../domain/board/types';
import type { Assignee, TaskCut } from '../../../types/task';
import { TaskCard } from '../../../components/TaskList/TaskCard';
import { TaskContextMenu } from '../../../components/TaskList/TaskContextMenu';
import { assigneeSectionColor } from '../../../utils/assigneeAvatars';
import type { TaskFocusState } from '../model/useTaskFocus';
import type { BoardDragApi } from '../model/useBoardDrag';

interface Props {
  state: BoardState;
  focus: TaskFocusState | null;
  cut: TaskCut;
  drag: BoardDragApi;
  onToggleStatus: (id: string) => void;
  menu: Omit<ComponentProps<typeof TaskContextMenu>, 'rect'>;
}

export function TaskFocusLayer({ state, focus, cut, drag, onToggleStatus, menu }: Props) {
  if (!focus) return null;
  const task = state.tasks.find((item) => item.id === focus.taskId && !item.archived);
  if (!task) return null;
  const color = cut === 'track' ? state.tracks.find((track) => track.id === task.trackId)?.color
    : cut === 'assignee' && focus.sectionKey ? assigneeSectionColor[focus.sectionKey as Assignee] : undefined;
  return <>
    <div className="task-focus-overlay" onPointerDown={menu.onClose}>
      <div className="task-focus-card" style={{ left: focus.rect.left, top: focus.rect.top, width: focus.rect.width,
        ...(color ? { ['--track-color' as string]: `var(--track-${color})` } : {}) }}
        onPointerDown={(event) => {
          event.stopPropagation();
          drag.taskDrag.startDrag(event, task, event.currentTarget,
            focus.sectionKey ? { sectionKey: focus.sectionKey } : undefined);
        }}>
        <TaskCard task={task} track={cut !== 'track' ? state.tracks.find((track) => track.id === task.trackId) : undefined}
          onToggleStatus={onToggleStatus} />
      </div>
    </div>
    <TaskContextMenu {...menu} rect={focus.rect} />
  </>;
}
