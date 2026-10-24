import { useState } from 'react';
import type { ITask } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import type { BoardApi } from './useBoard';
import { cloneTask, taskCommands } from '../../../domain/board/taskCommands';
import { useTranslation } from '../../../i18n/LangContext';
import { useToast } from '../../../components/Toast/ToastContext';

export function useBoardClipboard({ read, execute }: BoardApi) {
  const [tasks, setTasks] = useState<ITask[]>([]);
  const { t } = useTranslation();
  const { showToast } = useToast();
  // A clipboard entry is an intentional snapshot, while menu commands obtain
  // the live entity before calling these methods.
  const copyTask = (task: ITask) => { setTasks([cloneTask(task, task.id)]); showToast(t('toast.taskCopied')); };
  const cutTask = (task: ITask) => {
    setTasks([cloneTask(task, task.id)]);
    if (execute(taskCommands.archive(task.id), 'cutTask')) showToast(t('toast.taskCut'));
  };
  const pasteTask = (target: ITask) => {
    if (!tasks.length) return;
    const copy = { ...cloneTask(tasks[0], crypto.randomUUID()), trackId: target.trackId, archived: undefined };
    if (execute(taskCommands.insertAfter(target.id, copy), 'pasteTask')) showToast(t('toast.taskPasted'));
  };
  const trackTasks = (track: ITrack) => read().tasks.filter((task) => task.trackId === track.id && !task.archived);
  const copyTrack = (track: ITrack) => {
    const selected = trackTasks(track);
    if (!selected.length) { showToast(t('toast.noTasksToCopy')); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    showToast(t('toast.tasksCopiedCount', { count: selected.length }));
  };
  const cutTrack = (track: ITrack) => {
    const selected = trackTasks(track);
    if (!selected.length) { showToast(t('toast.noTasksToCut')); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    if (execute(taskCommands.archiveTrack(track.id), 'cutTasks')) showToast(t('toast.tasksCutCount', { count: selected.length }));
  };
  const pasteTrack = (track: ITrack) => {
    if (!tasks.length) return;
    const pasted = tasks.map((task) => ({ ...cloneTask(task, crypto.randomUUID()), trackId: track.id, archived: undefined }));
    if (execute(taskCommands.add(pasted), 'pasteTasks')) showToast(t('toast.tasksPastedCount', { count: pasted.length }));
  };
  const remove = (id: string) => setTasks((previous) => previous.filter((task) => task.id !== id));
  return { canPaste: tasks.length > 0, copyTask, cutTask, pasteTask, copyTrack, cutTrack, pasteTrack, remove };
}
