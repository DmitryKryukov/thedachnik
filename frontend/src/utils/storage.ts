import type { ITask } from '../types/task';
import type { ITrack } from '../types/track';
import { DEFAULT_TRACK_ID } from './trackCodec';
import { isPlainTask, isValidTask, parseTask } from './taskCodec';
import { allowStorageWrites, protectStorageKey, readStorageValue, writeStorageValue, type StorageWriteResult } from './storageAdapter';

export { isPlainTask, isValidTask, parseTask } from './taskCodec';
export const STORAGE_KEY = 'tasks';

export function loadTasksFromStorage(tracks: ITrack[]): ITask[] {
  const read = readStorageValue(STORAGE_KEY);
  if (!read.ok) {
    console.error('Ошибка чтения задач из localStorage:', read.error);
    return [];
  }
  if (read.value === null) return [];
  try {
    const parsed: unknown = JSON.parse(read.value);
    if (!Array.isArray(parsed)) throw new Error('Загруженные данные — не массив');
    const knownTrackIds = new Set(tracks.map((track) => track.id));
    const fallbackTrackId = tracks.find((track) => !track.archived)?.id ?? tracks[0]?.id ?? DEFAULT_TRACK_ID;
    const ids = new Set<string>();
    const tasks = parsed.map((task: unknown) => {
      if (!isValidTask(task) || !isPlainTask(task)) throw new Error('Некорректная задача в хранилище');
      const parsedTask = parseTask(task);
      if (ids.has(parsedTask.id)) throw new Error('Повторяющийся идентификатор задачи');
      ids.add(parsedTask.id);
      return knownTrackIds.has(parsedTask.trackId)
        ? parsedTask
        : { ...parsedTask, trackId: fallbackTrackId };
    });
    allowStorageWrites(STORAGE_KEY);
    return tasks;
  } catch (error) {
    protectStorageKey(STORAGE_KEY, error);
    console.error('Ошибка загрузки данных из localStorage:', error);
    return [];
  }
}

export function saveTasksToStorage(tasks: ITask[]): StorageWriteResult {
  const result = writeStorageValue(STORAGE_KEY, JSON.stringify(tasks));
  if (!result.ok) console.error('Ошибка сохранения данных в localStorage:', result.error);
  return result;
}
