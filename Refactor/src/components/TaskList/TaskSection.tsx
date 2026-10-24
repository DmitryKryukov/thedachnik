import type { MouseEvent as ReactMouseEvent, PointerEvent } from 'react';
import { Assignee, ITask, TaskCut, TaskType } from '../../types/task';
import { ITrack, TrackSort } from '../../types/track';
import type { CutSection } from '../../utils/taskCuts';
import { taskTypeIcons } from '../Icons/taskTypeIcons';
import { assigneeAvatars, assigneeColorClass, assigneeRotate, assigneeSectionColor } from '../../utils/assigneeAvatars';
import { ColumnShell } from '../Column/ColumnShell';
import { ColumnMenu } from '../Column/ColumnMenu';
import { useColumnMenu } from '../../hooks/useColumnMenu';
import { SectionMenu } from './SectionMenu';

interface TaskSectionProps {
  cut: TaskCut;
  section: CutSection;
  /** Инстансы задач секции (дубли — живые виды одной задачи). */
  tasks: ITask[];
  tracks: ITrack[];
  taskCount?: number;
  emptyMessage?: string;
  isDropTarget: boolean;
  draggingTaskId: string | null;
  taskDropTarget?: { taskId: string; isEnd: boolean } | null;
  /** Опции сортировки, скрытые для текущего разреза (поле разреза). */
  hiddenSorts?: TrackSort[];
  onAddTask: () => void;
  onSortSection: (sectionKey: string, sort: TrackSort) => void;
  onEdit: (task: ITask) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  /** Третий аргумент — ключ секции: фокус-мод тинтуется цветом колонки разреза. */
  onTaskContextMenu: (
    event: ReactMouseEvent<HTMLElement>,
    task: ITask,
    sectionKey?: string,
  ) => void;
}

// Секция альтернативного разреза: та же колонка ленты (классы .track),
// что и трек. Шапка не драгается; меню шапки — три точки (ховер + клик)
// и то же меню по ПКМ около курсора, но без буфера обмена (буфер —
// функция треков): «Добавить задачу» (создаёт с предустановленным
// значением секции) и «Сортировать» (флайаут). Разрезы по типам
// показывают в шапке иконку типа, по исполнителям — портрет и оттенок
// секции теми же значениями палитры треков (у «Без исполнителя» их нет).
export function TaskSection({
  cut,
  section,
  tasks,
  tracks,
  taskCount = 0,
  emptyMessage,
  isDropTarget,
  draggingTaskId,
  taskDropTarget = null,
  hiddenSorts = [],
  onAddTask,
  onSortSection,
  onEdit,
  onToggleStatus,
  onCardPointerDown,
  onTaskContextMenu,
}: TaskSectionProps) {
  // Оттенок секции — только у именованных секций исполнителей; «Без …»
  // и остальные разрезы остаются на базовом фоне колонки.
  const sectionColor =
    cut === 'assignee' && section.key in assigneeSectionColor
      ? assigneeSectionColor[section.key as Assignee]
      : undefined;
  const className = [
    'track',
    'task-section',
    sectionColor ? `track--color-${sectionColor}` : '',
    isDropTarget ? 'track--drop' : '',
  ]
    .filter(Boolean)
    .join(' ');

  // Иконка и портрет шапки выводятся по ключу секции; у секций «Без …»
  // их нет. Реестры те же, что у карточек и треков.
  const TypeIcon = cut === 'type' ? taskTypeIcons[section.key as TaskType] : null;
  const portrait =
    cut === 'assignee' ? assigneeAvatars[section.key as Assignee] : undefined;
  const portraitColor =
    cut === 'assignee' ? assigneeColorClass[section.key as Assignee] : undefined;
  const portraitRotate = cut === 'assignee' ? assigneeRotate(section.key) : undefined;

  const menu = useColumnMenu();
  const handleHeaderContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.task-section__menu')) return;
    menu.openContextMenu(event);
  };

  return (
    <ColumnShell
      className={className}
      sectionId={section.key}
      title={section.title}
      taskCount={taskCount}
      headerProps={{ onContextMenu: handleHeaderContextMenu }}
      icon={(
        <>
          {TypeIcon && <TypeIcon className="track__icon icon-24" />}
          {portrait && (
            <span
              className={`task__assignee-avatar${portraitColor ? ` ${portraitColor}` : ''}`}
              style={portraitRotate}
              aria-hidden="true"
            ><img src={portrait} alt="" /></span>
          )}
        </>
      )}
      tasks={tasks}
      tracks={tracks}
      emptyMessage={emptyMessage}
      draggingTaskId={draggingTaskId}
      taskDropTarget={taskDropTarget}
      onEdit={onEdit}
      onToggleStatus={onToggleStatus}
      onCardPointerDown={onCardPointerDown}
      onContextMenu={(event, task) => onTaskContextMenu(event, task, section.key)}
      onAddTask={onAddTask}
      menu={(
        <ColumnMenu controller={menu} isSection hiddenSorts={hiddenSorts} onSort={(sort) => onSortSection(section.key, sort)}>
          <SectionMenu
            canSort={tasks.length > 1}
            onAddTask={onAddTask}
            onClose={menu.close}
            onOpenSort={menu.openSortMenu}
          />
        </ColumnMenu>
      )}
    />
  );
}
