import type { MouseEvent, ReactNode } from 'react';
import { Track } from '../../../components/Track/Track';
import { Separator } from '../../../components/Column/Separator';
import { TaskSection } from '../../../components/TaskList/TaskSection';
import { TagMenu } from '../../../components/TaskList/TagMenu';
import { TypeMenu } from '../../../components/TaskList/TypeMenu';
import { AssigneeMenu } from '../../../components/TaskList/AssigneeMenu';
import { IconTagAdd, IconTrackAdd } from '../../../components/Icons';
import { IconConstructorPlus } from '../../../components/Icons';
import { IconCourierBackpackPlus } from '../../../components/Icons';
import type { MoveTasks, MoveEntry } from '../../../components/TaskList/SectionMoveMenu';
import type { ScopeMenuPlanning } from '../../../components/Track/TrackScopeMenu';
import { trackIconComponents } from '../../../components/Icons/trackIconRegistry';
import { typeSectionKey, assigneeSectionValue, separatorSectionValue, cutSectionKeysEqual, type CutSection } from '../../../utils/taskCuts';
import { useGrabScroll } from '../../../hooks/useGrabScroll';
import { useTracksScrollbar } from '../../../hooks/useTracksScrollbar';
import { useAlwaysShowAddTask } from '../../../hooks/useAlwaysShowAddTask';
import { useTranslation } from '../../../i18n/LangContext';
import type { ITask, TaskCut } from '../../../types/task';
import type { TrackSort } from '../../../types/track';
import type { BoardView } from '../model/useBoardView';
import { assigneeDropGap, tagDropGap, trackDropGap, typeDropGap, type BoardDragApi } from '../model/useBoardDrag';
import type { BoardDialogsApi } from '../model/useBoardDialogs';
import type { useBoardClipboard } from '../model/useBoardClipboard';
import { CUT_NONE_KEY } from '../../../utils/taskCuts';

interface Props {
  view: BoardView;
  drag: BoardDragApi;
  dialogs: BoardDialogsApi;
  clipboard: ReturnType<typeof useBoardClipboard>;
  onToggleStatus: (id: string) => void;
  onContextMenu: (event: MouseEvent<HTMLElement>, task: ITask, sectionKey?: string) => void;
  onSortTrack: (id: string, sort: TrackSort) => void;
  onSortSection: (key: string, sort: TrackSort) => void;
  onArchiveTrack: (id: string) => void;
  onArchiveTasks: (id: string) => void;
  onArchiveTag: (name: string) => void;
  onArchiveTagTasks: (name: string) => void;
  onStripTagTasks: (name: string) => void;
  onArchiveType: (name: string) => void;
  onArchiveTypeTasks: (name: string) => void;
  onStripTypeTasks: (name: string) => void;
  onArchiveAssignee: (id: string) => void;
  onArchiveAssigneeTasks: (id: string) => void;
  onStripAssigneeTasks: (id: string) => void;
  onArchiveNoneTasks: (cut: TaskCut) => void;
  /** Экспорт колонки: трек в ленте или сущность альтернативного разреза. */
  onExportColumn: (kind: 'track' | 'tag' | 'type' | 'assignee', entityId: string) => void;
  /** Экспорт колонки «Без …» альтернативного разреза (у трека её нет). */
  onExportNone: (cut: TaskCut) => void;
  /** «Перенести задачи» колонки: перенос всех задач секции-источника в цель. */
  onMoveColumnTasks: (cut: TaskCut, source: CutSection, target: CutSection) => void;
  /** Режим выборки «План»: меню колонки предлагает внести/убрать задачи. */
  scopeMode: boolean;
  /** Режим выборки «Задачи»: только «Убрать из скоупа». */
  scopeRemoveMode: boolean;
  onAddTasksToScope: (taskIds: string[]) => void;
  onRemoveTasksFromScope: (taskIds: string[]) => void;
}

export function BoardColumns({ view, drag, dialogs, clipboard, onToggleStatus, onContextMenu,
  onSortTrack, onSortSection, onArchiveTrack, onArchiveTasks, onArchiveTag, onArchiveTagTasks, onStripTagTasks,
  onArchiveType, onArchiveTypeTasks, onStripTypeTasks,
  onArchiveAssignee, onArchiveAssigneeTasks, onStripAssigneeTasks, onArchiveNoneTasks, onExportColumn, onExportNone,
  onMoveColumnTasks, scopeMode, scopeRemoveMode, onAddTasksToScope, onRemoveTasksFromScope }: Props) {
  const { t } = useTranslation();
  // Режим кнопки «Добавить задачу»: «always» — видна постоянно (настройка
  // по умолчанию), «hover» — скрыта до наведения на колонку.
  const { alwaysShowAddTask } = useAlwaysShowAddTask();
  // Пункт «Планирование скоупа»: действия над всеми задачами колонки/секции
  // (эталон ноябрьской сборки).
  const scopePlanningFor = (tasks: ITask[]): ScopeMenuPlanning | undefined => {
    const ids = tasks.map((task) => task.id);
    if (scopeMode) return {
      onAddAll: () => onAddTasksToScope(ids),
      onRemoveAll: () => onRemoveTasksFromScope(ids),
    };
    if (scopeRemoveMode && ids.length > 0) return { onRemoveAll: () => onRemoveTasksFromScope(ids) };
    return undefined;
  };
  const scroller = useGrabScroll<HTMLDivElement>();
  const scrollbar = useTracksScrollbar(scroller.ref);
  const taskDrag = drag.taskDrag;
  const onEdit = (task: ITask) => { if (!taskDrag.wasDragging()) dialogs.editTask(task); };
  // Иконка/мини-индикатор колонки-цели каскада «Перенести задачи»: у секций
  // тегов и типов — иконка сущности, у исполнителей — цветовой кружок 14×14
  // (мини-индикатор, без фотографии), у «Без …» — нет.
  const moveSectionIcon = (section: CutSection): ReactNode => {
    if (view.cut === 'track') {
      const track = view.activeTracks.find((item) => item.id === section.key);
      const Icon = track?.icon ? trackIconComponents[track.icon] : null;
      return Icon ? <Icon className="track-menu__item-icon icon-16" /> : null;
    }
    if (view.cut === 'tag') {
      const tag = view.tags.find((item) => item.name === section.title);
      const Icon = tag?.icon ? trackIconComponents[tag.icon] : null;
      return Icon ? <Icon className="track-menu__item-icon icon-16" /> : null;
    }
    if (view.cut === 'type') {
      const type = view.types.find((item) => typeSectionKey(item.name) === section.key);
      const Icon = type?.icon ? trackIconComponents[type.icon] : null;
      return Icon ? <Icon className="track-menu__item-icon icon-16" /> : null;
    }
    if (view.cut === 'assignee') {
      const assignee = view.assignees.find((item) => item.id === assigneeSectionValue(section.key));
      if (!assignee) return null;
      const style = assignee.color
        ? { ['--assignee-color' as string]: `var(--track-${assignee.color})` } : undefined;
      return <span className="track-move-menu__avatar" style={style} aria-hidden="true" />;
    }
    return null;
  };
  // Цвет колонки-цели для тинта текста пункта «Перенести задачи».
  const moveSectionColor = (section: CutSection): string | undefined => {
    if (view.cut === 'track') return view.activeTracks.find((item) => item.id === section.key)?.color;
    if (view.cut === 'tag') return view.tags.find((item) => item.name === section.title)?.color;
    if (view.cut === 'type') return view.types.find((item) => typeSectionKey(item.name) === section.key)?.color;
    if (view.cut === 'assignee') return view.assignees.find((item) => item.id === assigneeSectionValue(section.key))?.color;
    return undefined;
  };
  // Все колонки разреза, включая текущую: каждая цель переносит все задачи
  // текущей секции в себя одной undo-точкой. Текущая колонка показана
  // задизейбленной (перенос в себя — no-op). Линии-сепараторы не
  // кликабельны, но отражаются линейкой-дивайдером в своей позиции.
  const buildMoveTasks = (source: CutSection): MoveTasks => {
    const entries: MoveEntry[] = [];
    for (const section of view.cutSections) {
      if (section.separator) {
        const hasPrev = entries.length > 0 && entries[entries.length - 1].kind === 'column';
        if (hasPrev) entries.push({ kind: 'divider', key: `move-div-${section.key}` });
        continue;
      }
      const isCurrent = cutSectionKeysEqual(view.cut, source.key, section.key);
      entries.push({
        kind: 'column',
        column: {
          key: section.key,
          title: section.title,
          icon: moveSectionIcon(section),
          color: moveSectionColor(section),
          disabled: isCurrent,
          onMove: () => onMoveColumnTasks(view.cut, source, section),
        },
      });
    }
    return { entries };
  };
  return <main className="main-content-wrapper">
    <div className="main-content" data-board-cut={view.cut}>
      <div className="tracks-scrollbar-host">
        <div className="tracks-scroller" ref={scroller.ref} onPointerDown={scroller.onPointerDown}
          onPointerCancel={scroller.onPointerCancel} data-grab={scroller.isGrabMode} data-grabbing={scroller.isGrabbing}>
          <div className="tracks" data-board-columns
            data-add-buttons={alwaysShowAddTask ? 'always' : 'hover'}
            data-add-tasks={view.filteredTasks.length === 0 ? 'always' : undefined}>
            {view.cut === 'track' ? view.renderTracks.map((track) => track.separator ? (
              <Separator key={track.id} id={track.id}
                isDragSource={drag.trackDrag.drag?.entity.id === track.id}
                dropGapClass={trackDropGap(view.renderTracks, drag.trackDrag, track)}
                onEdit={() => { if (!drag.trackDrag.wasDragging()) dialogs.editTrack(track); }}
                onDuplicate={() => drag.duplicateTrack(track)}
                onDelete={() => dialogs.deleteTrack(track.id)}
                onPointerDown={(event) => {
                  if (scroller.isGrabMode && !event.altKey) return;
                  drag.trackDrag.startDrag(event, track, { fullColumn: true });
                }}
              />
            ) : <Track key={track.id} track={track}
              tasks={view.tasksByTrack.get(track.id) ?? []}
              taskCount={(view.tasksByTrack.get(track.id) ?? []).length}
              tags={view.tags} types={view.types} assignees={view.assignees}
              emptyMessage={view.emptyMessage} isDropTarget={taskDrag.targetTrackId === track.id}
              isDragSource={drag.trackDrag.drag?.entity.id === track.id} draggingTaskId={taskDrag.drag?.task.id ?? null}
              taskDropTarget={taskDrag.targetTrackId === track.id ? taskDrag.dropTarget : null}
              dropGapClass={trackDropGap(view.renderTracks, drag.trackDrag, track)}
              onAddTask={() => dialogs.openTask(track.id)} onEdit={onEdit} onToggleStatus={onToggleStatus}
              onCardPointerDown={(event, task) => { if (!scroller.isGrabMode) taskDrag.startDrag(event, task); }}
              onTaskContextMenu={onContextMenu}
              onHeaderPointerDown={(event) => {
                if (scroller.isGrabMode && !event.altKey) return;
                drag.trackDrag.startDrag(event, track);
              }}
              onEditTrack={(track) => { if (!drag.trackDrag.wasDragging()) dialogs.editTrack(track); }}
              onDuplicateTrack={drag.duplicateTrack} onExportColumn={(track) => onExportColumn('track', track.id)}
              onCutTrackTasks={clipboard.cutTrack}
              onCopyTrackTasks={clipboard.copyTrack} onPasteTrackTasks={clipboard.pasteTrack} canPaste={clipboard.canPaste}
              onSortTrack={onSortTrack} onArchiveTrack={onArchiveTrack} onArchiveTasks={onArchiveTasks}
              moveTasks={buildMoveTasks({ key: track.id, title: track.name })}
              scopePlanning={scopePlanningFor(view.tasksByTrack.get(track.id) ?? [])}
            />            ) : view.visibleCutSections.map((section) => {
              // Линия-сепаратор в альтернативном разрезе: та же колонка без
              // задач — цели драга колонок; модалка и меню берутся из
              // сущности по id (имена у линий могут повторяться).
              if (section.separator) {
                const tag = view.cut === 'tag'
                  ? view.tags.find((item) => item.id === separatorSectionValue(section.key)) : undefined;
                const type = view.cut === 'type'
                  ? view.types.find((item) => item.id === separatorSectionValue(section.key)) : undefined;
                const assignee = view.cut === 'assignee'
                  ? view.assignees.find((item) => item.id === separatorSectionValue(section.key)) : undefined;
                const id = separatorSectionValue(section.key);
                return <Separator key={section.key} id={id}
                  isDragSource={tag ? drag.tagDrag.drag?.entity.id === tag.id
                    : type ? drag.typeDrag.drag?.entity.id === type.id
                    : drag.assigneeDrag.drag?.entity.id === assignee?.id}
                  dropGapClass={tag ? tagDropGap(view.tags, drag.tagDrag, tag)
                    : type ? typeDropGap(view.types, drag.typeDrag, type)
                    : assigneeDropGap(view.assignees, drag.assigneeDrag, assignee!)}
                  onEdit={() => { if (tag) dialogs.editTag(tag); else if (type) dialogs.editType(type); else if (assignee) dialogs.editAssignee(assignee); }}
                  onDuplicate={() => { if (tag) drag.duplicateTag(tag); else if (type) drag.duplicateType(type); else if (assignee) drag.duplicateAssignee(assignee); }}
                  onDelete={() => { if (tag) dialogs.deleteTagById(tag.id!); else if (type) dialogs.deleteTypeById(type.id!); else if (assignee) dialogs.deleteAssigneeById(assignee.id); }}
                  onPointerDown={(event) => {
                    if (scroller.isGrabMode && !event.altKey) return;
                    if (tag) drag.tagDrag.startDrag(event, tag, { fullColumn: true });
                    else if (type) drag.typeDrag.startDrag(event, type, { fullColumn: true });
                    else if (assignee) drag.assigneeDrag.startDrag(event, assignee, { fullColumn: true });
                  }}
                />;
              }
              // Сущности — только у секций тег/тип/assignee-разрезов (у «Без …»
              // их нет): дают иконку, цвет, драг шапки и полное меню.
              const tag = view.cut === 'tag' && section.key !== CUT_NONE_KEY
                ? view.tags.find((item) => item.name === section.title)
                : undefined;
              const type = view.cut === 'type' && section.key !== CUT_NONE_KEY
                ? view.types.find((item) => typeSectionKey(item.name) === section.key)
                : undefined;
              const assignee = view.cut === 'assignee' && section.key !== CUT_NONE_KEY
                ? view.assignees.find((item) => item.id === assigneeSectionValue(section.key))
                : undefined;
              // Колонка «Без …» в альтернативных разрезах получает буфер,
              // архив задач и экспорт колонки: операции действуют на
              // задачи без значения.
              const noneMenu = view.cut === 'track' ? undefined : {
                canPaste: clipboard.canPaste,
                onCut: () => clipboard.cutNone(view.cut),
                onCopy: () => clipboard.copyNone(view.cut),
                onPaste: () => clipboard.pasteNone(view.cut),
                onArchiveTasks: () => onArchiveNoneTasks(view.cut),
                onExport: () => onExportNone(view.cut),
              };
              const isTypeDragSource = type ? drag.typeDrag.drag?.entity.name === type.name : false;
              const isAssigneeDragSource = assignee ? drag.assigneeDrag.drag?.entity.id === assignee.id : false;
              // Каскад «Правка задач» секции-сущности: вырезать/копировать/
              // вставить действуют на весь тег/тип/исполнителя по сущности.
              const entityEditTasks = tag ? {
                canPaste: clipboard.canPaste,
                isEmpty: (view.cutInstances.get(section.key)?.length ?? 0) === 0,
                onCut: () => clipboard.cutTag(tag),
                onCopy: () => clipboard.copyTag(tag),
                onPaste: () => clipboard.pasteTag(tag),
              } : type ? {
                canPaste: clipboard.canPaste,
                isEmpty: (view.cutInstances.get(section.key)?.length ?? 0) === 0,
                onCut: () => clipboard.cutType(type),
                onCopy: () => clipboard.copyType(type),
                onPaste: () => clipboard.pasteType(type),
              } : assignee ? {
                canPaste: clipboard.canPaste,
                isEmpty: (view.cutInstances.get(section.key)?.length ?? 0) === 0,
                onCut: () => clipboard.cutAssignee(assignee),
                onCopy: () => clipboard.copyAssignee(assignee),
                onPaste: () => clipboard.pasteAssignee(assignee),
              } : undefined;
              return <TaskSection key={section.key} cut={view.cut} section={section}
                tracks={view.activeTracks} tags={view.tags} types={view.types} assignees={view.assignees}
                tag={tag} type={type} assignee={assignee}
                tasks={view.cutInstances.get(section.key) ?? []} taskCount={(view.cutInstances.get(section.key) ?? []).length}
                emptyMessage={view.emptyMessage} isDropTarget={taskDrag.targetSectionId === section.key}
                isDragSource={tag ? drag.tagDrag.drag?.entity.name === tag.name
                  : type ? isTypeDragSource : isAssigneeDragSource}
                draggingTaskId={taskDrag.drag?.task.id ?? null}
                taskDropTarget={taskDrag.targetSectionId === section.key ? taskDrag.dropTarget : null}
                hiddenSorts={view.cut === 'assignee' ? ['assignee'] : []}
                dropGapClass={tag ? tagDropGap(view.tags, drag.tagDrag, tag)
                  : type ? typeDropGap(view.types, drag.typeDrag, type)
                  : assignee ? assigneeDropGap(view.assignees, drag.assigneeDrag, assignee) : ''}
                onAddTask={() => dialogs.openTaskInSection(section, view.cut)} onSortSection={onSortSection}
                onEdit={onEdit} onToggleStatus={onToggleStatus} onTaskContextMenu={onContextMenu}
                onCardPointerDown={(event, task) => {
                  if (!scroller.isGrabMode) taskDrag.startDrag(event, task, undefined, { sectionKey: section.key });
                }}
                onHeaderPointerDown={tag || type || assignee ? (event) => {
                  if (scroller.isGrabMode && !event.altKey) return;
                  if (tag) drag.tagDrag.startDrag(event, tag);
                  else if (type) drag.typeDrag.startDrag(event, type);
                  else if (assignee) drag.assigneeDrag.startDrag(event, assignee);
                } : undefined}
                noneMenu={noneMenu}
                editTasks={entityEditTasks}
                moveTasks={buildMoveTasks(section)}
                scopePlanning={scopePlanningFor(view.cutInstances.get(section.key) ?? [])}
                onEditTag={tag ? (item) => { if (!drag.tagDrag.wasDragging()) dialogs.editTag(item); } : undefined}
                onEditType={type ? (item) => { if (!drag.typeDrag.wasDragging()) dialogs.editType(item); } : undefined}
                onEditAssignee={assignee ? (item) => { if (!drag.assigneeDrag.wasDragging()) dialogs.editAssignee(item); } : undefined}
                menu={tag ? (controller) => (
                  <TagMenu tag={tag} taskCount={view.cutInstances.get(section.key)?.length ?? 0}
                    onClose={controller.close} onOpenSort={controller.openSortMenu}
                    onOpenEditTasks={controller.openEditMenu}
                    onOpenMoveTasks={controller.openMoveMenu}
                    onAddTask={() => dialogs.openTaskInSection(section, view.cut)}
                    onEditTag={dialogs.editTag} onDuplicateTag={drag.duplicateTag}
                    onExportColumn={(item) => onExportColumn('tag', item.id ?? item.name)}
                    onStripTagTasks={(item) => onStripTagTasks(item.name)}
                    onArchiveTag={onArchiveTag} onArchiveTagTasks={onArchiveTagTasks} />
                ) : type ? (controller) => (
                  <TypeMenu type={type} taskCount={view.cutInstances.get(section.key)?.length ?? 0}
                    onClose={controller.close} onOpenSort={controller.openSortMenu}
                    onOpenEditTasks={controller.openEditMenu}
                    onOpenMoveTasks={controller.openMoveMenu}
                    onAddTask={() => dialogs.openTaskInSection(section, view.cut)}
                    onEditType={dialogs.editType} onDuplicateType={drag.duplicateType}
                    onExportColumn={(item) => onExportColumn('type', item.id ?? item.name)}
                    onStripTypeTasks={(item) => onStripTypeTasks(item.name)}
                    onArchiveType={onArchiveType} onArchiveTypeTasks={onArchiveTypeTasks} />
                ) : assignee ? (controller) => (
                  <AssigneeMenu assignee={assignee} taskCount={view.cutInstances.get(section.key)?.length ?? 0}
                    onClose={controller.close} onOpenSort={controller.openSortMenu}
                    onOpenEditTasks={controller.openEditMenu}
                    onOpenMoveTasks={controller.openMoveMenu}
                    onAddTask={() => dialogs.openTaskInSection(section, view.cut)}
                    onEditAssignee={dialogs.editAssignee} onDuplicateAssignee={drag.duplicateAssignee}
                    onExportColumn={(item) => onExportColumn('assignee', item.id)}
                    onStripAssigneeTasks={(item) => onStripAssigneeTasks(item.id)}
                    onArchiveAssignee={onArchiveAssignee} onArchiveAssigneeTasks={onArchiveAssigneeTasks} />
                ) : undefined}
              />;
            })}
            {view.cut === 'track' && <button type="button" className="track track--new" onClick={dialogs.openTrack}>
              <span className="track__new-label">{t('track.new')}</span><IconTrackAdd className="track__new-icon icon-24" />
            </button>}
            {view.cut === 'tag' && <button type="button" className="track track--new" onClick={dialogs.openTag}>
              <span className="track__new-label">{t('tag.new')}</span><IconTagAdd className="track__new-icon icon-24" />
            </button>}
            {view.cut === 'type' && <button type="button" className="track track--new" onClick={dialogs.openType}>
              <span className="track__new-label">{t('type.new')}</span><IconConstructorPlus className="track__new-icon icon-24" />
            </button>}
            {view.cut === 'assignee' && <button type="button" className="track track--new" onClick={dialogs.openAssignee}>
              <span className="track__new-label">{t('assignee.new')}</span><IconCourierBackpackPlus className="track__new-icon icon-24" />
            </button>}
          </div>
        </div>
        <div className={`tracks-scrollbar${scrollbar.visible ? ' tracks-scrollbar--visible' : ''}`} aria-hidden="true">
          <div className="tracks-scrollbar__thumb" ref={scrollbar.thumbRef} />
        </div>
      </div>
    </div>
  </main>;
}
