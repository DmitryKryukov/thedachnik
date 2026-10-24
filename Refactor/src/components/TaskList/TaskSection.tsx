import type { HTMLAttributes, MouseEvent as ReactMouseEvent, PointerEvent, ReactNode } from 'react';
import { Assignee, ITask, TaskCut, TaskType } from '../../types/task';
import { ITrack, TrackSort } from '../../types/track';
import type { ITag } from '../../types/tag';
import { CUT_NONE_KEY, type CutSection } from '../../utils/taskCuts';
import { taskTypeIcons } from '../Icons/taskTypeIcons';
import { trackIconComponents } from '../Icons/trackIconRegistry';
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
  /** Сущности тегов для иконок чипов в карточках. */
  tags?: ITag[];
  /** Сущность тега для секции тег-разреза: иконка, цвет, правка по клику. */
  tag?: ITag;
  taskCount?: number;
  emptyMessage?: string;
  isDropTarget: boolean;
  isDragSource?: boolean;
  draggingTaskId: string | null;
  taskDropTarget?: { taskId: string; isEnd: boolean } | null;
  /** Опции сортировки, скрытые для текущего разреза (поле разреза). */
  hiddenSorts?: TrackSort[];
  dropGapClass?: string;
  onAddTask: () => void;
  onSortSection: (sectionKey: string, sort: TrackSort) => void;
  onEdit: (task: ITask) => void;
  onToggleStatus: (id: string) => void;
  onCardPointerDown: (event: PointerEvent<HTMLElement>, task: ITask) => void;
  /** Драг колонки тега за шапку: только у секций-сущностей тег-разреза. */
  onHeaderPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  /** Правка тега по клику по шапке (как у треков). */
  onEditTag?: (tag: ITag) => void;
  /** Содержимое меню шапки: по умолчанию — меню секции, у тегов — TagMenu.
      Колбэк получает контроллер попапа для close/openSortMenu. */
  menu?: (controller: ReturnType<typeof useColumnMenu>) => ReactNode;
  /** Третий аргумент — ключ секции: фокус-мод тинтуется цветом колонки разреза. */
  onTaskContextMenu: (
    event: ReactMouseEvent<HTMLElement>,
    task: ITask,
    sectionKey?: string,
  ) => void;
}

// Секция альтернативного разреза: та же колонка ленты (классы .track),
// что и трек. Секции тегов — сущности: шапка драгается, тинтуется цветом
// тега, клик открывает правку, меню — зеркало трекового (буфер, правка,
// дубль, архив); остальные секции сохраняют прежнее меню «добавить +
// сортировать» без буфера. Разрезы по типам показывают в шапке иконку
// типа, по исполнителям — портрет и оттенок секции.
export function TaskSection({
  cut,
  section,
  tasks,
  tracks,
  tags,
  tag,
  taskCount = 0,
  emptyMessage,
  isDropTarget,
  isDragSource = false,
  draggingTaskId,
  taskDropTarget = null,
  hiddenSorts = [],
  dropGapClass = '',
  onAddTask,
  onSortSection,
  onEdit,
  onToggleStatus,
  onCardPointerDown,
  onHeaderPointerDown,
  onEditTag,
  menu,
  onTaskContextMenu,
}: TaskSectionProps) {
  // Оттенок секции — у именованных секций исполнителей и у тегов с цветом;
  // «Без …» и остальные разрезы остаются на базовом фоне колонки.
  const sectionColor =
    cut === 'assignee' && section.key in assigneeSectionColor
      ? assigneeSectionColor[section.key as Assignee]
      : tag?.color;
  const className = [
    'track',
    'task-section',
    tag ? 'task-section--tag-entity' : '',
    sectionColor ? `track--color-${sectionColor}` : '',
    isDropTarget ? 'track--drop' : '',
    isDragSource ? 'track--drag-source' : '',
    dropGapClass,
  ]
    .filter(Boolean)
    .join(' ');

  // Иконка и портрет шапки выводятся по ключу секции; у секций «Без …»
  // их нет. Реестры те же, что у карточек и треков; у тегов — иконка
  // сущности.
  const TypeIcon = cut === 'type' && section.key !== CUT_NONE_KEY
    ? taskTypeIcons[section.key as TaskType]
    : null;
  const TagIcon = tag?.icon ? trackIconComponents[tag.icon] : null;
  const portrait =
    cut === 'assignee' ? assigneeAvatars[section.key as Assignee] : undefined;
  const portraitColor =
    cut === 'assignee' ? assigneeColorClass[section.key as Assignee] : undefined;
  const portraitRotate = cut === 'assignee' ? assigneeRotate(section.key) : undefined;

  const menuController = useColumnMenu();
  // ПКМ по пустому месту колонки открывает меню шапки около курсора —
  // как у треков: задачи и кнопки исключены (у задачи своё меню).
  const handleColumnContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.task-section__menu, .track-header__count, .track__add-task, .task')) return;
    menuController.openContextMenu(event);
  };
  // Клик по шапке тега открывает правку — как у треков; меню (три точки
  // и попап), счётчик исключаются, драг гасит последующий клик меткой
  // wasDragging.
  const handleHeaderClick = (event: ReactMouseEvent<HTMLElement>) => {
    if (!tag || !onEditTag) return;
    if ((event.target as HTMLElement).closest('.task-section__menu, .track-header__count')) return;
    onEditTag(tag);
  };

  const headerProps: HTMLAttributes<HTMLElement> = {};
  if (onHeaderPointerDown) headerProps.onPointerDown = onHeaderPointerDown;
  if (tag && onEditTag) headerProps.onClick = handleHeaderClick;

  return (
    <ColumnShell
      className={className}
      sectionId={section.key}
      title={section.title}
      taskCount={taskCount}
      headerProps={headerProps}
      onColumnContextMenu={handleColumnContextMenu}
      icon={(
        <>
          {TypeIcon && <TypeIcon className="track__icon icon-24" />}
          {TagIcon && <TagIcon className="track__icon icon-24" />}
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
      tags={tags}
      emptyMessage={emptyMessage}
      draggingTaskId={draggingTaskId}
      taskDropTarget={taskDropTarget}
      onEdit={onEdit}
      onToggleStatus={onToggleStatus}
      onCardPointerDown={onCardPointerDown}
      onContextMenu={(event, task) => onTaskContextMenu(event, task, section.key)}
      onAddTask={onAddTask}
      menu={(
        <ColumnMenu controller={menuController} isSection hiddenSorts={hiddenSorts} onSort={(sort) => onSortSection(section.key, sort)}>
          {menu ? menu(menuController) : (
            <SectionMenu
              canSort={tasks.length > 1}
              onAddTask={onAddTask}
              onClose={menuController.close}
              onOpenSort={menuController.openSortMenu}
            />
          )}
        </ColumnMenu>
      )}
    />
  );
}
