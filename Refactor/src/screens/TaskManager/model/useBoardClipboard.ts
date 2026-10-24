import { useState } from 'react';
import type { ITask } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import type { ITag } from '../../../types/tag';
import type { BoardApi } from './useBoard';
import { cloneTask, taskCommands } from '../../../domain/board/taskCommands';
import { tagCommands } from '../../../domain/board/tagCommands';
import { mergeTagLists } from '../../../utils/tags';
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
  // Теги: операции «все задачи тега» глобальны — включая задачи в треках,
  // исключённых из разрезов; счётчик тоста показывает полный объём.
  const withTag = (tag: ITag) => read().tasks.filter((task) =>
    !task.archived && (task.tags?.some((value) => value.toLowerCase() === tag.name.toLowerCase()) ?? false));
  const copyTag = (tag: ITag) => {
    const selected = withTag(tag);
    if (!selected.length) { showToast(t('toast.noTasksToCopy')); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    showToast(t('toast.tasksCopiedCount', { count: selected.length }));
  };
  const cutTag = (tag: ITag) => {
    const selected = withTag(tag);
    if (!selected.length) { showToast(t('toast.noTasksToCut')); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    // Вырезать из тега = освободить от тега: задачи остаются в своих треках
    // и проваливаются в «Без тегов».
    if (execute(tagCommands.strip(tag.name), 'cutTagTasks')) showToast(t('toast.tasksCutCount', { count: selected.length }));
  };
  const pasteTag = (tag: ITag) => {
    if (!tasks.length) return;
    // Вставка создаёт копии с новыми id; задачи остаются в своих треках,
    // целевой тег добавляется к прочим тегам копии.
    const pasted = tasks.map((task) => ({ ...cloneTask(task, crypto.randomUUID()), archived: undefined,
      tags: mergeTagLists(task.tags ?? [], [tag.name]) }));
    if (execute(taskCommands.add(pasted), 'pasteTagTasks')) showToast(t('toast.tasksPastedCount', { count: pasted.length }));
  };
  const remove = (id: string) => setTasks((previous) => previous.filter((task) => task.id !== id));
  return { canPaste: tasks.length > 0, copyTask, cutTask, pasteTask, copyTrack, cutTrack, pasteTrack,
    copyTag, cutTag, pasteTag, remove };
}
