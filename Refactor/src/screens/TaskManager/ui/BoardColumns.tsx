import type { MouseEvent } from 'react';
import { Track } from '../../../components/Track/Track';
import { TaskSection } from '../../../components/TaskList/TaskSection';
import { IconTrackAdd } from '../../../components/Icons';
import { useGrabScroll } from '../../../hooks/useGrabScroll';
import { useTracksScrollbar } from '../../../hooks/useTracksScrollbar';
import { useTranslation } from '../../../i18n/LangContext';
import type { ITask } from '../../../types/task';
import type { TrackSort } from '../../../types/track';
import type { BoardView } from '../model/useBoardView';
import { trackDropGap, type BoardDragApi } from '../model/useBoardDrag';
import type { BoardDialogsApi } from '../model/useBoardDialogs';
import type { useBoardClipboard } from '../model/useBoardClipboard';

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
}

export function BoardColumns({ view, drag, dialogs, clipboard, onToggleStatus, onContextMenu,
  onSortTrack, onSortSection, onArchiveTrack, onArchiveTasks }: Props) {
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
              emptyMessage={view.emptyMessage} isDropTarget={taskDrag.targetTrackId === track.id}
              isDragSource={drag.trackDrag.drag?.track.id === track.id} draggingTaskId={taskDrag.drag?.task.id ?? null}
              taskDropTarget={taskDrag.targetTrackId === track.id ? taskDrag.dropTarget : null}
              dropGapClass={trackDropGap(view.activeTracks, drag.trackDrag, track)}
              onAddTask={() => dialogs.openTask(track.id)} onEdit={onEdit} onToggleStatus={onToggleStatus}
              onCardPointerDown={(event, task) => { if (!scroller.isGrabMode) taskDrag.startDrag(event, task); }}
              onTaskContextMenu={onContextMenu}
              onHeaderPointerDown={(event) => { if (!scroller.isGrabMode) drag.trackDrag.startTrackDrag(event, track); }}
              onEditTrack={(track) => { if (!drag.trackDrag.wasDragging()) dialogs.editTrack(track); }}
              onDuplicateTrack={drag.duplicateTrack} onCutTrackTasks={clipboard.cutTrack}
              onCopyTrackTasks={clipboard.copyTrack} onPasteTrackTasks={clipboard.pasteTrack} canPaste={clipboard.canPaste}
              onSortTrack={onSortTrack} onArchiveTrack={onArchiveTrack} onArchiveTasks={onArchiveTasks}
            />) : view.visibleCutSections.map((section) => <TaskSection key={section.key} cut={view.cut} section={section}
              tracks={view.activeTracks}
              tasks={view.cutInstances.get(section.key) ?? []} taskCount={view.cutTotals.get(section.key) ?? 0}
              emptyMessage={view.emptyMessage} isDropTarget={taskDrag.targetSectionId === section.key}
              draggingTaskId={taskDrag.drag?.task.id ?? null}
              taskDropTarget={taskDrag.targetSectionId === section.key ? taskDrag.dropTarget : null}
              hiddenSorts={view.cut === 'assignee' ? ['assignee'] : []}
              onAddTask={() => dialogs.openTaskInSection(section, view.cut)} onSortSection={onSortSection}
              onEdit={onEdit} onToggleStatus={onToggleStatus} onTaskContextMenu={onContextMenu}
              onCardPointerDown={(event, task) => {
                if (!scroller.isGrabMode) taskDrag.startDrag(event, task, undefined, { sectionKey: section.key });
              }}
            />)}
            {view.cut === 'track' && <button type="button" className="track track--new" onClick={dialogs.openTrack}>
              <span className="track__new-label">{t('track.new')}</span><IconTrackAdd className="track__new-icon icon-24" />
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
