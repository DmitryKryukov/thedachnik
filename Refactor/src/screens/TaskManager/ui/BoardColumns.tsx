import type { MouseEvent } from 'react';
import { Track } from '../../../components/Track/Track';
import { Separator } from '../../../components/Column/Separator';
import { TaskSection } from '../../../components/TaskList/TaskSection';
import { TagMenu } from '../../../components/TaskList/TagMenu';
import { TypeMenu } from '../../../components/TaskList/TypeMenu';
import { AssigneeMenu } from '../../../components/TaskList/AssigneeMenu';
import { IconTagAdd, IconTrackAdd } from '../../../components/Icons';
import { IconConstructorPlus } from '../../../components/Icons';
import { IconCourierBackpackPlus } from '../../../components/Icons';
import { typeSectionKey, assigneeSectionValue, separatorSectionValue } from '../../../utils/taskCuts';
import { useGrabScroll } from '../../../hooks/useGrabScroll';
import { useTracksScrollbar } from '../../../hooks/useTracksScrollbar';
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
}

export function BoardColumns({ view, drag, dialogs, clipboard, onToggleStatus, onContextMenu,
  onSortTrack, onSortSection, onArchiveTrack, onArchiveTasks, onArchiveTag, onArchiveTagTasks, onStripTagTasks,
  onArchiveType, onArchiveTypeTasks, onStripTypeTasks,
  onArchiveAssignee, onArchiveAssigneeTasks, onStripAssigneeTasks, onArchiveNoneTasks }: Props) {
  const { t } = useTranslation();
  const scroller = useGrabScroll<HTMLDivElement>();
  const scrollbar = useTracksScrollbar(scroller.ref);
  const taskDrag = drag.taskDrag;
  const onEdit = (task: ITask) => { if (!taskDrag.wasDragging()) dialogs.editTask(task); };
  return <main className="main-content-wrapper">
    <div className="main-content" data-board-cut={view.cut}>
      <div className="tracks-scrollbar-host">
        <div className="tracks-scroller" ref={scroller.ref} onPointerDown={scroller.onPointerDown}
          onPointerCancel={scroller.onPointerCancel} data-grab={scroller.isGrabMode} data-grabbing={scroller.isGrabbing}>
          <div className="tracks" data-board-columns>
            {view.cut === 'track' ? view.renderTracks.map((track) => track.separator ? (
              <Separator key={track.id} id={track.id} name={track.name}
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
              tasks={view.tasksByTrack.get(track.id) ?? []} taskCount={view.totalTasksByTrack.get(track.id) ?? 0}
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
              onDuplicateTrack={drag.duplicateTrack} onCutTrackTasks={clipboard.cutTrack}
              onCopyTrackTasks={clipboard.copyTrack} onPasteTrackTasks={clipboard.pasteTrack} canPaste={clipboard.canPaste}
              onSortTrack={onSortTrack} onArchiveTrack={onArchiveTrack} onArchiveTasks={onArchiveTasks}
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
                return <Separator key={section.key} id={id} name={section.title}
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
              // Колонка «Без …» в альтернативных разрезах получает буфер
              // и архив задач: операции действуют на задачи без значения.
              const noneMenu = view.cut === 'track' ? undefined : {
                canPaste: clipboard.canPaste,
                onCut: () => clipboard.cutNone(view.cut),
                onCopy: () => clipboard.copyNone(view.cut),
                onPaste: () => clipboard.pasteNone(view.cut),
                onArchiveTasks: () => onArchiveNoneTasks(view.cut),
              };
              const isTypeDragSource = type ? drag.typeDrag.drag?.entity.name === type.name : false;
              const isAssigneeDragSource = assignee ? drag.assigneeDrag.drag?.entity.id === assignee.id : false;
              return <TaskSection key={section.key} cut={view.cut} section={section}
                tracks={view.activeTracks} tags={view.tags} types={view.types} assignees={view.assignees}
                tag={tag} type={type} assignee={assignee}
                tasks={view.cutInstances.get(section.key) ?? []} taskCount={view.cutTotals.get(section.key) ?? 0}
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
                onEditTag={tag ? (item) => { if (!drag.tagDrag.wasDragging()) dialogs.editTag(item); } : undefined}
                onEditType={type ? (item) => { if (!drag.typeDrag.wasDragging()) dialogs.editType(item); } : undefined}
                onEditAssignee={assignee ? (item) => { if (!drag.assigneeDrag.wasDragging()) dialogs.editAssignee(item); } : undefined}
                menu={tag ? (controller) => (
                  <TagMenu tag={tag} taskCount={view.cutInstances.get(section.key)?.length ?? 0}
                    canPaste={clipboard.canPaste} onClose={controller.close} onOpenSort={controller.openSortMenu}
                    onAddTask={() => dialogs.openTaskInSection(section, view.cut)}
                    onEditTag={dialogs.editTag} onDuplicateTag={drag.duplicateTag}
                    onStripTagTasks={(item) => onStripTagTasks(item.name)}
                    onCutTagTasks={clipboard.cutTag} onCopyTagTasks={clipboard.copyTag}
                    onPasteTagTasks={clipboard.pasteTag}
                    onArchiveTag={onArchiveTag} onArchiveTagTasks={onArchiveTagTasks} />
                ) : type ? (controller) => (
                  <TypeMenu type={type} taskCount={view.cutInstances.get(section.key)?.length ?? 0}
                    canPaste={clipboard.canPaste} onClose={controller.close} onOpenSort={controller.openSortMenu}
                    onAddTask={() => dialogs.openTaskInSection(section, view.cut)}
                    onEditType={dialogs.editType} onDuplicateType={drag.duplicateType}
                    onStripTypeTasks={(item) => onStripTypeTasks(item.name)}
                    onCutTypeTasks={clipboard.cutType} onCopyTypeTasks={clipboard.copyType}
                    onPasteTypeTasks={clipboard.pasteType}
                    onArchiveType={onArchiveType} onArchiveTypeTasks={onArchiveTypeTasks} />
                ) : assignee ? (controller) => (
                  <AssigneeMenu assignee={assignee} taskCount={view.cutInstances.get(section.key)?.length ?? 0}
                    canPaste={clipboard.canPaste} onClose={controller.close} onOpenSort={controller.openSortMenu}
                    onAddTask={() => dialogs.openTaskInSection(section, view.cut)}
                    onEditAssignee={dialogs.editAssignee} onDuplicateAssignee={drag.duplicateAssignee}
                    onStripAssigneeTasks={(item) => onStripAssigneeTasks(item.id)}
                    onCutAssigneeTasks={clipboard.cutAssignee} onCopyAssigneeTasks={clipboard.copyAssignee}
                    onPasteAssigneeTasks={clipboard.pasteAssignee}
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
