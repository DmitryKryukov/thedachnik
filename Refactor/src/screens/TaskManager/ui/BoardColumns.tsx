import type { MouseEvent } from 'react';
import { Track } from '../../../components/Track/Track';
import { TaskSection } from '../../../components/TaskList/TaskSection';
import { TagMenu } from '../../../components/TaskList/TagMenu';
import { IconTagAdd, IconTrackAdd } from '../../../components/Icons';
import { useGrabScroll } from '../../../hooks/useGrabScroll';
import { useTracksScrollbar } from '../../../hooks/useTracksScrollbar';
import { useTranslation } from '../../../i18n/LangContext';
import type { ITask } from '../../../types/task';
import type { TrackSort } from '../../../types/track';
import type { BoardView } from '../model/useBoardView';
import { tagDropGap, trackDropGap, type BoardDragApi } from '../model/useBoardDrag';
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
}

export function BoardColumns({ view, drag, dialogs, clipboard, onToggleStatus, onContextMenu,
  onSortTrack, onSortSection, onArchiveTrack, onArchiveTasks, onArchiveTag, onArchiveTagTasks, onStripTagTasks }: Props) {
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
            {view.cut === 'track' ? view.activeTracks.map((track) => <Track key={track.id} track={track}
              tasks={view.tasksByTrack.get(track.id) ?? []} taskCount={view.totalTasksByTrack.get(track.id) ?? 0}
              tags={view.tags}
              emptyMessage={view.emptyMessage} isDropTarget={taskDrag.targetTrackId === track.id}
              isDragSource={drag.trackDrag.drag?.entity.id === track.id} draggingTaskId={taskDrag.drag?.task.id ?? null}
              taskDropTarget={taskDrag.targetTrackId === track.id ? taskDrag.dropTarget : null}
              dropGapClass={trackDropGap(view.activeTracks, drag.trackDrag, track)}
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
            />) : view.visibleCutSections.map((section) => {
              // Сущность тега — только у секций тег-разреза (у «Без тегов»
              // её нет): даёт иконку, цвет, драг шапки и полное меню.
              const tag = view.cut === 'tag' && section.key !== CUT_NONE_KEY
                ? view.tags.find((item) => item.name === section.title)
                : undefined;
              return <TaskSection key={section.key} cut={view.cut} section={section}
                tracks={view.activeTracks} tags={view.tags} tag={tag}
                tasks={view.cutInstances.get(section.key) ?? []} taskCount={view.cutTotals.get(section.key) ?? 0}
                emptyMessage={view.emptyMessage} isDropTarget={taskDrag.targetSectionId === section.key}
                isDragSource={tag ? drag.tagDrag.drag?.entity.name === tag.name : false}
                draggingTaskId={taskDrag.drag?.task.id ?? null}
                taskDropTarget={taskDrag.targetSectionId === section.key ? taskDrag.dropTarget : null}
                hiddenSorts={view.cut === 'assignee' ? ['assignee'] : []}
                dropGapClass={tag ? tagDropGap(view.tags, drag.tagDrag, tag) : ''}
                onAddTask={() => dialogs.openTaskInSection(section, view.cut)} onSortSection={onSortSection}
                onEdit={onEdit} onToggleStatus={onToggleStatus} onTaskContextMenu={onContextMenu}
                onCardPointerDown={(event, task) => {
                  if (!scroller.isGrabMode) taskDrag.startDrag(event, task, undefined, { sectionKey: section.key });
                }}
                onHeaderPointerDown={tag ? (event) => {
                  if (scroller.isGrabMode && !event.altKey) return;
                  drag.tagDrag.startDrag(event, tag);
                } : undefined}
                onEditTag={tag ? (item) => { if (!drag.tagDrag.wasDragging()) dialogs.editTag(item); } : undefined}
                menu={tag ? (controller) => (
                  <TagMenu tag={tag} taskCount={view.cutInstances.get(section.key)?.length ?? 0}
                    canPaste={clipboard.canPaste} onClose={controller.close} onOpenSort={controller.openSortMenu}
                    onAddTask={() => dialogs.openTaskInSection(section, view.cut)}
                    onEditTag={dialogs.editTag} onDuplicateTag={drag.duplicateTag}
                    onStripTagTasks={(item) => onStripTagTasks(item.name)}
                    onCutTagTasks={clipboard.cutTag} onCopyTagTasks={clipboard.copyTag}
                    onPasteTagTasks={clipboard.pasteTag}
                    onArchiveTag={onArchiveTag} onArchiveTagTasks={onArchiveTagTasks} />
                ) : undefined}
              />;
            })}
            {view.cut === 'track' && <button type="button" className="track track--new" onClick={dialogs.openTrack}>
              <span className="track__new-label">{t('track.new')}</span><IconTrackAdd className="track__new-icon icon-24" />
            </button>}
            {view.cut === 'tag' && <button type="button" className="track track--new" onClick={dialogs.openTag}>
              <span className="track__new-label">{t('tag.new')}</span><IconTagAdd className="track__new-icon icon-24" />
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
