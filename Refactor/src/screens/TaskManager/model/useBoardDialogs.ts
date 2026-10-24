import { useCallback, useState } from 'react';
import type { ComponentProps } from 'react';
import type { TaskModal } from '../../../components/Modals/TaskModal';
import type { TrackModal } from '../../../components/Modals/TrackModal';
import type { TrackEditModal } from '../../../components/Modals/TrackEditModal';
import type { ITask, TaskCut, TaskDraft, TaskType } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import { cutSectionValue, CUT_NONE_KEY, type CutSection } from '../../../utils/taskCuts';
import { taskCommands, taskFromDraft } from '../../../domain/board/taskCommands';
import { trackCommands } from '../../../domain/board/trackCommands';
import { useTranslation } from '../../../i18n/LangContext';
import { useToast } from '../../../components/Toast/ToastContext';
import type { BoardApi } from './useBoard';

type EntityDialog = { kind: 'closed' }
  | { kind: 'createTask'; trackId: string; prefill?: Partial<TaskDraft> }
  | { kind: 'editTask'; taskId: string; fromFocus: boolean }
  | { kind: 'createTrack' } | { kind: 'editTrack'; trackId: string };
type UtilityDialog = 'settings' | 'account' | 'hotkeys' | 'help' | null;

export function useBoardDialogs(board: BoardApi, saveTaskDraftOnClose: boolean) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [entity, setEntity] = useState<EntityDialog>({ kind: 'closed' });
  const [utility, setUtility] = useState<UtilityDialog>(null);
  const closeEntity = useCallback(() => setEntity({ kind: 'closed' }), []);
  const closeUtility = useCallback(() => setUtility(null), []);
  const openTrack = () => setEntity({ kind: 'createTrack' });
  const openTask = (trackId?: string) => {
    const track = board.read().tracks.find((item) => !item.archived && (!trackId || item.id === trackId));
    if (!track) { openTrack(); return; }
    setEntity({ kind: 'createTask', trackId: track.id });
  };
  const openTaskInSection = (section: CutSection, cut: TaskCut) => {
    const track = board.read().tracks.find((item) => !item.archived);
    if (!track) { openTrack(); return; }
    const value = cutSectionValue(cut, section.key);
    let prefill: Partial<TaskDraft> = {};
    if (section.key !== CUT_NONE_KEY && value !== null) {
      if (cut === 'assignee') prefill = { assignees: [value] };
      if (cut === 'tag') prefill = { tags: [section.title] };
      if (cut === 'type') prefill = { type: value as TaskType };
    }
    setEntity({ kind: 'createTask', trackId: track.id, prefill });
  };
  const editTask = (task: ITask, fromFocus = false) => setEntity({ kind: 'editTask', taskId: task.id, fromFocus });
  const editTrack = (track: ITrack) => setEntity({ kind: 'editTrack', trackId: track.id });

  const saveTask = (draft: TaskDraft, keepOpen: boolean) => {
    if (entity.kind === 'createTask') {
      const task = taskFromDraft(draft, entity.trackId, crypto.randomUUID(), new Date(), t('taskModal.titleNew'));
      if (!board.execute(taskCommands.create(task), 'createTask')) return;
      showToast(t('toast.taskCreated'));
      if (keepOpen) setEntity({ kind: 'editTask', taskId: task.id, fromFocus: false });
      else closeEntity();
    } else if (entity.kind === 'editTask') {
      if (board.execute(taskCommands.update(entity.taskId, draft), 'updateTask')) showToast(t('toast.taskSaved'));
      if (!keepOpen) closeEntity();
    }
  };
  const createTrack: ComponentProps<typeof TrackModal>['onSubmit'] = (name, color, icon, excludedFromCuts, completeOnMove) => {
    const track: ITrack = { id: crypto.randomUUID(), name: name.trim() || t('track.new'), color, icon,
      excludedFromCuts: excludedFromCuts || undefined, completeOnMove: completeOnMove || undefined };
    board.execute(trackCommands.create(track), 'createTrack');
    showToast(t('toast.trackCreated'));
    return track;
  };
  const taskProps: ComponentProps<typeof TaskModal> = {
    open: entity.kind === 'createTask' || entity.kind === 'editTask',
    task: entity.kind === 'editTask' ? board.state.tasks.find((task) => task.id === entity.taskId) ?? null : null,
    prefill: entity.kind === 'createTask' ? entity.prefill : undefined,
    instantOverlay: entity.kind === 'editTask' && entity.fromFocus,
    saveTaskDraftOnClose, onClose: closeEntity,
    onSubmit: (draft) => saveTask(draft, false), onSaveKeepOpen: (draft) => saveTask(draft, true),
    onArchive: (id) => {
      if (board.execute(taskCommands.archive(id), 'archiveTask')) showToast(t('toast.taskArchived'));
      closeEntity();
    },
  };
  const trackProps: ComponentProps<typeof TrackModal> = {
    open: entity.kind === 'createTrack', onClose: closeEntity,
    onSubmit: (...args) => { createTrack(...args); closeEntity(); },
    onSaveKeepOpen: (name, color, icon, excludedFromCuts, completeOnMove) => {
      const track: ITrack = { id: crypto.randomUUID(), name: name.trim() || t('track.new'), color, icon, excludedFromCuts, completeOnMove };
      board.execute(trackCommands.create(track), 'createTrack');
      showToast(t('toast.trackCreated'));
      setEntity({ kind: 'editTrack', trackId: track.id });
    },
  };
  const trackEditProps: ComponentProps<typeof TrackEditModal> = {
    open: entity.kind === 'editTrack',
    track: entity.kind === 'editTrack' ? board.state.tracks.find((track) => track.id === entity.trackId) : undefined,
    onClose: closeEntity,
    onSave: (id, name, color, icon) => {
      if (board.execute(trackCommands.update(id, { name, color, icon }), 'renameTrack')) showToast(t('toast.trackSaved'));
    },
    onArchive: (id) => {
      if (board.execute(trackCommands.archive(id), 'archiveTrack')) showToast(t('toast.trackArchived'));
    },
    onToggleTrackCutsExclusion: (id, enabled) => { board.execute(trackCommands.update(id, { excludedFromCuts: enabled || undefined }), 'excludeTrackFromCuts'); },
    onToggleTrackCompleteOnMove: (id, enabled) => { board.execute(trackCommands.update(id, { completeOnMove: enabled || undefined }), 'completeOnMove'); },
  };
  return { entity, utility, setUtility, closeUtility, isOpen: entity.kind !== 'closed' || utility !== null,
    openTask, openTaskInSection, openTrack, editTask, editTrack, taskProps, trackProps, trackEditProps };
}

export type BoardDialogsApi = ReturnType<typeof useBoardDialogs>;
