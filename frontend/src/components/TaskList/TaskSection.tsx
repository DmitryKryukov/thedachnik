import type { HTMLAttributes, MouseEvent as ReactMouseEvent, PointerEvent, ReactNode } from 'react';
import { ITask, TaskCut } from '../../types/task';
import { ITrack, TrackSort } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';
import { CUT_NONE_KEY, type CutSection } from '../../utils/taskCuts';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { assigneePortrait, assigneeRotate } from '../../utils/assigneeAvatars';
import { ColumnShell } from '../Column/ColumnShell';
import { ColumnMenu, type EditTasks } from '../Column/ColumnMenu';
import type { ScopeMenuPlanning } from '../Track/TrackScopeMenu';
import type { MoveTasks } from './SectionMoveMenu';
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
  /** Сущности типов для иконок чипов в карточках. */
  types?: IType[];
  /** Сущности исполнителей для бейджей в карточках. */
  assignees?: IAssignee[];
  /** Сущность тега для секции тег-разреза: иконка, цвет, правка по клику. */
  tag?: ITag;
  /** Сущность типа для секции тип-разреза: иконка, цвет, правка по клику. */
  type?: IType;
  /** Сущность исполнителя для секции assignee-разреза: портрет, цвет, правка по клику. */
  assignee?: IAssignee;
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
  /** Драг колонки сущности за шапку (теги, типы, исполнители). */
  onHeaderPointerDown?: (event: PointerEvent<HTMLElement>) => void;
  /** Правка тега по клику по шапке (как у треков). */
  onEditTag?: (tag: ITag) => void;
  /** Правка типа по клику по шапке (как у тегов). */
  onEditType?: (type: IType) => void;
  /** Правка исполнителя по клику по шапке (как у тегов). */
  onEditAssignee?: (assignee: IAssignee) => void;
  /** Содержимое меню шапки: по умолчанию — меню секции, у сущностей — их меню.
      Колбэк получает контроллер попапа для close/openSortMenu. */
  menu?: (controller: ReturnType<typeof useColumnMenu>) => ReactNode;
  /** Каскад «Правка задач» для секции сущности (у секций-тегов/типов/
      исполнителей). Для «Без …» берётся из noneMenu, для прочих — no-op. */
  editTasks?: EditTasks;
  /** Каскад «Перенести задачи»: список колонок-целей для текущей секции. */
  moveTasks?: MoveTasks;
  scopePlanning?: ScopeMenuPlanning;
  /** Буфер и архив для секции «Без …»: меню получает пункты вырезать/
      копировать/вставить/архивировать задачи по аналогии с сущностями.
      Экспорт колонки возможен, пока в ней есть задачи. */
  noneMenu?: {
    canPaste: boolean;
    onCut: () => void;
    onCopy: () => void;
    onPaste: () => void;
    onArchiveTasks: () => void;
    onExport?: () => void;
  };
  /** Третий аргумент — ключ секции: фокус-мод тинтуется цветом колонки разреза. */
  onTaskContextMenu: (
    event: ReactMouseEvent<HTMLElement>,
    task: ITask,
    sectionKey?: string,
  ) => void;
}

// Секция альтернативного разреза: та же колонка ленты (классы .track),
// что и трек. Секции тегов, типов и исполнителей — сущности: шапка
// драгается, тинтуется цветом сущности, клик открывает правку, меню —
// зеркало трекового (буфер, правка, дубль, архив); остальные секции
// секция «Без …» получает буфер и архив задач (вырезание — архив,
// вставка кладёт копии без значения). Разрез по исполнителям показывает
// в шапке портрет и оттенок секции.
export function TaskSection({
  section,
  tasks,
  tracks,
  tags,
  types,
  assignees,
  tag,
  type,
  assignee,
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
  onEditType,
  onEditAssignee,
  menu,
  noneMenu,
  editTasks,
  moveTasks,
  scopePlanning,
  onTaskContextMenu,
}: TaskSectionProps) {
  // Оттенок секции — цвет сущности (исполнителя, тега, типа); «Без …»
  // и остальные разрезы остаются на базовом фоне колонки.
  const sectionColor = assignee?.color ?? tag?.color ?? type?.color;
  const className = [
    'track',
    'task-section',
    tag ? 'task-section--tag-entity' : '',
    type ? 'task-section--type-entity' : '',
    assignee ? 'task-section--assignee-entity' : '',
    sectionColor ? `track--color-${sectionColor}` : '',
    isDropTarget ? 'track--drop' : '',
    isDragSource ? 'track--drag-source' : '',
    dropGapClass,
  ]
    .filter(Boolean)
    .join(' ');

  // Иконка и портрет шапки выводятся по сущности; у секций «Без …»
  // их нет. Реестр тот же, что у карточек и треков.
  const TypeEntityIcon = type?.icon ? trackIconComponents[type.icon] : null;
  const TagIcon = tag?.icon ? trackIconComponents[tag.icon] : null;
  const portrait = assignee ? assigneePortrait(assignee) : undefined;
  const portraitStyle = assignee
    ? {
        ...(assignee.color ? { ['--assignee-color' as string]: `var(--track-${assignee.color})` } : {}),
        ...assigneeRotate(assignee),
      }
    : undefined;

  const menuController = useColumnMenu();
  // Каскад «Правка задач» секции: у секций-сущностей приходит прops-ом,
  // у «Без …» — из noneMenu, у прочих — no-op (действий нет).
  const columnEditTasks: EditTasks = editTasks ?? (noneMenu
    ? {
        canPaste: noneMenu.canPaste,
        isEmpty: taskCount === 0,
        onCut: noneMenu.onCut,
        onCopy: noneMenu.onCopy,
        onPaste: noneMenu.onPaste,
      }
    : { canPaste: false, isEmpty: true, onCut: () => undefined, onCopy: () => undefined, onPaste: () => undefined });
  // ПКМ по пустому месту колонки открывает меню шапки около курсора —
  // как у треков: задачи и кнопки исключены (у задачи своё меню).
  const handleColumnContextMenu = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.task-section__menu, .track-header__count, .track__add-task, .task')) return;
    menuController.openContextMenu(event);
  };
  // Клик по шапке сущности открывает правку — как у треков; меню (три
  // точки и попап), счётчик исключаются, драг гасит последующий клик
  // меткой wasDragging.
  const handleHeaderClick = (event: ReactMouseEvent<HTMLElement>) => {
    if ((event.target as HTMLElement).closest('.task-section__menu, .track-header__count')) return;
    if (tag && onEditTag) onEditTag(tag);
    else if (type && onEditType) onEditType(type);
    else if (assignee && onEditAssignee) onEditAssignee(assignee);
  };

  const headerProps: HTMLAttributes<HTMLElement> = {};
  if (onHeaderPointerDown) headerProps.onPointerDown = onHeaderPointerDown;
  if ((tag && onEditTag) || (type && onEditType) || (assignee && onEditAssignee)) headerProps.onClick = handleHeaderClick;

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
          {TypeEntityIcon && <TypeEntityIcon className="track__icon icon-24" />}
          {TagIcon && <TagIcon className="track__icon icon-24" />}
          {portrait && (
            <span
              className="task__assignee-avatar"
              style={portraitStyle}
              aria-hidden="true"
            ><img src={portrait} alt="" /></span>
          )}
        </>
      )}
      tasks={tasks}
      tracks={tracks}
      tags={tags}
      types={types}
      assignees={assignees}
      emptyMessage={emptyMessage}
      draggingTaskId={draggingTaskId}
      taskDropTarget={taskDropTarget}
      onEdit={onEdit}
      onToggleStatus={onToggleStatus}
      onCardPointerDown={onCardPointerDown}
      onContextMenu={(event, task) => onTaskContextMenu(event, task, section.key)}
      onAddTask={onAddTask}
      menu={(
        <ColumnMenu controller={menuController} isSection hiddenSorts={hiddenSorts} editTasks={columnEditTasks} moveTasks={moveTasks} scopePlanning={scopePlanning} onSort={(sort) => onSortSection(section.key, sort)}>
          {menu ? menu(menuController) : section.key === CUT_NONE_KEY && noneMenu ? (
            <SectionMenu
              taskCount={tasks.length}
              onAddTask={onAddTask}
              onClose={menuController.close}
              onOpenSort={menuController.openSortMenu}
              onOpenEditTasks={menuController.openEditMenu}
              onOpenMoveTasks={menuController.openMoveMenu}
              onExportColumn={noneMenu.onExport}
              onArchiveTasks={noneMenu.onArchiveTasks}
            />
          ) : (
            <SectionMenu
              taskCount={tasks.length}
              onAddTask={onAddTask}
              onClose={menuController.close}
              onOpenSort={menuController.openSortMenu}
              onOpenEditTasks={menuController.openEditMenu}
              onOpenMoveTasks={menuController.openMoveMenu}
              onArchiveTasks={() => undefined}
            />
          )}
        </ColumnMenu>
      )}
    />
  );
}
