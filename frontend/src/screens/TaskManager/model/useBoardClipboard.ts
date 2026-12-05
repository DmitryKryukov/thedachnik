import { useState } from 'react';
import type { ITask } from '../../../types/task';
import type { ITrack } from '../../../types/track';
import type { ITag } from '../../../types/tag';
import type { IType } from '../../../types/type';
import type { IAssignee } from '../../../types/assignee';
import type { BoardApi } from './useBoard';
import { cloneTask, taskCommands } from '../../../domain/board/taskCommands';
import { tagCommands } from '../../../domain/board/tagCommands';
import { typeCommands } from '../../../domain/board/typeCommands';
import { assigneeCommands } from '../../../domain/board/assigneeCommands';
import { mergeTagLists } from '../../../utils/tags';
import { matchesCut } from '../../../domain/cuts/membership';
import { CUT_NONE_KEY } from '../../../utils/taskCuts';
import type { TaskCut } from '../../../types/task';
import { useTranslation } from '../../../i18n/LangContext';
import { useToast } from '../../../components/Toast/ToastContext';
import type { ScopeInsert } from '../../../domain/board/selectionCommands';
import type { BoardUpdate } from '../../../domain/board/types';

export function useBoardClipboard({ read, execute }: BoardApi, scopeInsert?: ScopeInsert) {
  const [tasks, setTasks] = useState<ITask[]>([]);
  const { t } = useTranslation();
  const { showToast } = useToast();
  // Вставленные копии в режиме «Задачи» выборки сразу входят в её скоуп.
  const insert = (update: BoardUpdate, ids: string[]): BoardUpdate =>
    (scopeInsert ? scopeInsert(update, ids) : update);
  // A clipboard entry is an intentional snapshot, while menu commands obtain
  // the live entity before calling these methods.
  const copyTask = (task: ITask) => { setTasks([cloneTask(task, task.id)]); showToast(t('toast.taskCopied', { name: task.title }), { kind: 'copied' }); };
  const cutTask = (task: ITask) => {
    setTasks([cloneTask(task, task.id)]);
    if (execute(taskCommands.archive(task.id), 'cutTask')) showToast(t('toast.taskCut', { name: task.title }), { kind: 'cut' });
  };
  const pasteTask = (target: ITask) => {
    if (!tasks.length) return;
    const copy = { ...cloneTask(tasks[0], crypto.randomUUID()), trackId: target.trackId, archived: undefined };
    if (execute(insert(taskCommands.insertAfter(target.id, copy), [copy.id]), 'pasteTask')) showToast(t('toast.taskPasted', { name: tasks[0].title }), { kind: 'pasted' });
  };
  const trackTasks = (track: ITrack) => read().tasks.filter((task) => task.trackId === track.id && !task.archived);
  const copyTrack = (track: ITrack) => {
    const selected = trackTasks(track);
    if (!selected.length) { showToast(t('toast.noTasksToCopy'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    showToast(t('toast.tasksCopiedCount'), { kind: 'copied', count: selected.length });
  };
  const cutTrack = (track: ITrack) => {
    const selected = trackTasks(track);
    if (!selected.length) { showToast(t('toast.noTasksToCut'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    if (execute(taskCommands.archiveTrack(track.id), 'cutTasks')) showToast(t('toast.tasksCutCount'), { kind: 'cut', count: selected.length });
  };
  const pasteTrack = (track: ITrack) => {
    if (!tasks.length) return;
    const pasted = tasks.map((task) => ({ ...cloneTask(task, crypto.randomUUID()), trackId: track.id, archived: undefined }));
    if (execute(insert(taskCommands.add(pasted), pasted.map((task) => task.id)), 'pasteTasks')) showToast(t('toast.tasksPastedCount'), { kind: 'pasted', count: pasted.length });
  };
  // Теги: операции «все задачи тега» глобальны — включая задачи в треках,
  // исключённых из разрезов; счётчик тоста показывает полный объём.
  const withTag = (tag: ITag) => read().tasks.filter((task) =>
    !task.archived && (task.tags?.some((value) => value.toLowerCase() === tag.name.toLowerCase()) ?? false));
  const copyTag = (tag: ITag) => {
    const selected = withTag(tag);
    if (!selected.length) { showToast(t('toast.noTasksToCopy'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    showToast(t('toast.tasksCopiedCount'), { kind: 'copied', count: selected.length });
  };
  const cutTag = (tag: ITag) => {
    const selected = withTag(tag);
    if (!selected.length) { showToast(t('toast.noTasksToCut'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    // Вырезать из тега = освободить от тега: задачи остаются в своих треках
    // и проваливаются в «Без тегов».
    if (execute(tagCommands.strip(tag.name), 'cutTagTasks')) showToast(t('toast.tasksCutCount'), { kind: 'cut', count: selected.length });
  };
  const pasteTag = (tag: ITag) => {
    if (!tasks.length) return;
    // Вставка создаёт копии с новыми id; задачи остаются в своих треках,
    // целевой тег добавляется к прочим тегам копии.
    const pasted = tasks.map((task) => ({ ...cloneTask(task, crypto.randomUUID()), archived: undefined,
      tags: mergeTagLists(task.tags ?? [], [tag.name]) }));
    if (execute(insert(taskCommands.add(pasted), pasted.map((task) => task.id)), 'pasteTagTasks')) showToast(t('toast.tasksPastedCount'), { kind: 'pasted', count: pasted.length });
  };
  // Типы: операции «все задачи типа» глобальны — включая задачи в треках,
  // исключённых из разрезов; счётчик тоста показывает полный объём.
  // Вставка в колонку типа ставит копиям целевой тип: поле однозначно,
  // дополнительного значения не существует (в отличие от тега).
  const withType = (type: IType) => read().tasks.filter((task) =>
    !task.archived && task.type?.toLowerCase() === type.name.toLowerCase());
  const copyType = (type: IType) => {
    const selected = withType(type);
    if (!selected.length) { showToast(t('toast.noTasksToCopy'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    showToast(t('toast.tasksCopiedCount'), { kind: 'copied', count: selected.length });
  };
  const cutType = (type: IType) => {
    const selected = withType(type);
    if (!selected.length) { showToast(t('toast.noTasksToCut'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    // Вырезать из типа = освободить от типа: задачи остаются в своих
    // треках и проваливаются в «Без типа».
    if (execute(typeCommands.strip(type.name), 'cutTypeTasks')) showToast(t('toast.tasksCutCount'), { kind: 'cut', count: selected.length });
  };
  const pasteType = (type: IType) => {
    if (!tasks.length) return;
    const pasted = tasks.map((task) => ({ ...cloneTask(task, crypto.randomUUID()), archived: undefined,
      type: type.name }));
    if (execute(insert(taskCommands.add(pasted), pasted.map((task) => task.id)), 'pasteTypeTasks')) showToast(t('toast.tasksPastedCount'), { kind: 'pasted', count: pasted.length });
  };
  // Исполнители: операции «все задачи исполнителя» глобальны — включая
  // задачи в треках, исключённых из разрезов; счётчик тоста показывает
  // полный объём. Значения — идентификаторы сущностей.
  const withAssignee = (assignee: IAssignee) => read().tasks.filter((task) =>
    !task.archived && (task.assignees?.includes(assignee.id) ?? false));
  const copyAssignee = (assignee: IAssignee) => {
    const selected = withAssignee(assignee);
    if (!selected.length) { showToast(t('toast.noTasksToCopy'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    showToast(t('toast.tasksCopiedCount'), { kind: 'copied', count: selected.length });
  };
  const cutAssignee = (assignee: IAssignee) => {
    const selected = withAssignee(assignee);
    if (!selected.length) { showToast(t('toast.noTasksToCut'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    // Вырезать из исполнителя = снять его: задачи остаются в своих треках
    // и проваливаются в «Без исполнителя».
    if (execute(assigneeCommands.strip(assignee.id), 'cutAssigneeTasks')) showToast(t('toast.tasksCutCount'), { kind: 'cut', count: selected.length });
  };
  const pasteAssignee = (assignee: IAssignee) => {
    if (!tasks.length) return;
    // Вставка создаёт копии с новыми id; задачи остаются в своих треках,
    // целевой исполнитель добавляется к прочим значениям копии.
    const pasted = tasks.map((task) => {
      const next = { ...cloneTask(task, crypto.randomUUID()), archived: undefined };
      const list = [...(task.assignees ?? []), assignee.id];
      next.assignees = list;
      return next;
    });
    if (execute(insert(taskCommands.add(pasted), pasted.map((task) => task.id)), 'pasteAssigneeTasks')) showToast(t('toast.tasksPastedCount'), { kind: 'pasted', count: pasted.length });
  };
  // Колонки «Без …»: задачи без значения разреза, глобально — включая
  // треки, исключённые из разрезов. Вырезать = положить в буфер и убрать
  // из колонки (архив, как у вырезания из трека); вставка кладёт копии
  // без значения разреза; «Архивировать задачи» — тот же предикат.
  const withNone = (cut: TaskCut) => read().tasks.filter((task) =>
    !task.archived && matchesCut(task, cut, CUT_NONE_KEY));
  const copyNone = (cut: TaskCut) => {
    const selected = withNone(cut);
    if (!selected.length) { showToast(t('toast.noTasksToCopy'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    showToast(t('toast.tasksCopiedCount'), { kind: 'copied', count: selected.length });
  };
  const cutNone = (cut: TaskCut) => {
    const selected = withNone(cut);
    if (!selected.length) { showToast(t('toast.noTasksToCut'), { kind: 'error' }); return; }
    setTasks(selected.map((task) => cloneTask(task, task.id)));
    if (execute(taskCommands.archiveWhere((task) => matchesCut(task, cut, CUT_NONE_KEY)), 'cutNoneTasks')) {
      showToast(t('toast.tasksCutCount'), { kind: 'cut', count: selected.length });
    }
  };
  const pasteNone = (cut: TaskCut) => {
    if (!tasks.length) return;
    // Вставка в «Без …» кладёт копии без значения разреза: значение
    // колонки — отсутствие значения, поле копии чистится целиком.
    const pasted = tasks.map((task) => {
      const next = { ...cloneTask(task, crypto.randomUUID()), archived: undefined };
      if (cut === 'tag') next.tags = undefined;
      if (cut === 'type') next.type = undefined;
      if (cut === 'assignee') next.assignees = undefined;
      return next;
    });
    if (execute(insert(taskCommands.add(pasted), pasted.map((task) => task.id)), 'pasteNoneTasks')) showToast(t('toast.tasksPastedCount'), { kind: 'pasted', count: pasted.length });
  };
  const archiveNoneTasks = (cut: TaskCut) => {
    // Пункт меню показывается только непустой колонке; гонка с опустевшей
    // колонкой — безопасный no-op без undo-точки.
    if (execute(taskCommands.archiveWhere((task) => matchesCut(task, cut, CUT_NONE_KEY)), 'archiveNoneTasks')) {
      showToast(t('toast.tasksArchived'), { kind: 'archived' });
    }
  };
  const remove = (id: string) => setTasks((previous) => previous.filter((task) => task.id !== id));
  return { canPaste: tasks.length > 0, copyTask, cutTask, pasteTask, copyTrack, cutTrack, pasteTrack,
    copyTag, cutTag, pasteTag, copyType, cutType, pasteType, copyAssignee, cutAssignee, pasteAssignee,
    copyNone, cutNone, pasteNone, archiveNoneTasks, remove };
}
