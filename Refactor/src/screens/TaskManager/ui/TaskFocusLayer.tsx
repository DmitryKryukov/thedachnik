import type { ComponentProps } from 'react';
import type { BoardState } from '../../../domain/board/types';
import type { Assignee, TaskCut } from '../../../types/task';
import { TaskCard } from '../../../components/TaskList/TaskCard';
import { TaskContextMenu } from '../../../components/TaskList/TaskContextMenu';
import { assigneeSectionColor } from '../../../utils/assigneeAvatars';
import { tagSectionKey } from '../../../utils/taskCuts';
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
  // Оттенок фокус-карточки — цвет колонки, где лежит инстанс: у треков —
  // цвет трека, у исполнителей — палитра секции, у тегов — цвет сущности
  // тега по ключу секции (без регистра); «Без …» остаётся на базовом фоне.
  const color = cut === 'track' ? state.tracks.find((track) => track.id === task.trackId)?.color
    : cut === 'assignee' && focus.sectionKey ? assigneeSectionColor[focus.sectionKey as Assignee]
    : cut === 'tag' && focus.sectionKey
      ? state.tags.find((item) => !item.archived && tagSectionKey(item.name) === focus.sectionKey)?.color
      : undefined;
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
          tags={state.tags.filter((item) => !item.archived)}
          onToggleStatus={onToggleStatus} />
      </div>
    </div>
    <TaskContextMenu {...menu} rect={focus.rect} />
  </>;
}
