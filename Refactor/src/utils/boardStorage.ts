import { ITask } from '../types/task';
import { ITrack, TRACK_COLORS, TRACK_ICONS } from '../types/track';
import { isValidTask, parseTask, isPlainTask } from './storage';

export const BOARD_FILE_EXTENSION = 'json';

export interface BoardData {
  version: number;
  tracks: ITrack[];
  tasks: ITask[];
}

function isValidTrack(value: unknown): value is ITrack {
  const track = value as ITrack;
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof track.id === 'string' &&
    typeof track.name === 'string'
  );
}

function normalizeTrack(track: ITrack): ITrack {
  const color = (TRACK_COLORS as readonly unknown[]).includes(track.color)
    ? track.color
    : undefined;
  const icon = (TRACK_ICONS as readonly unknown[]).includes(track.icon)
    ? track.icon
    : undefined;
  return {
    id: track.id,
    name: track.name,
    ...(color ? { color } : {}),
    ...(icon ? { icon } : {}),
    ...(track.archived ? { archived: true } : {}),
  };
}

export function serializeBoard(tracks: ITrack[], tasks: ITask[]): string {
  const data: BoardData = { version: 1, tracks, tasks };
  return JSON.stringify(data, null, 2);
}

export function parseBoard(raw: string): BoardData | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch (error) {
    console.error('Не удалось разобрать JSON доски:', error);
    return null;
  }

  if (typeof parsed !== 'object' || parsed === null) {
    console.error('Доска — не объект');
    return null;
  }

  const { tracks, tasks } = parsed as Record<string, unknown>;
  if (!Array.isArray(tracks) || !Array.isArray(tasks)) {
    console.error('В доске должны быть массивы tracks и tasks');
    return null;
  }

  const validTracks = tracks
    .filter(isValidTrack)
    .map((track) => normalizeTrack(track));

  const knownTrackIds = new Set(validTracks.map((track) => track.id));
  const fallbackTrackId = validTracks[0]?.id ?? 'default';

  const validTasks = tasks
    .filter((task): task is Record<string, unknown> => {
      if (!isValidTask(task)) {
        console.error('Отброшена некорректная задача:', task);
        return false;
      }
      return isPlainTask(task);
    })
    .map((task) => {
      const parsedTask = parseTask(task);
      return knownTrackIds.has(parsedTask.trackId)
        ? parsedTask
        : { ...parsedTask, trackId: fallbackTrackId };
    });

  return { version: 1, tracks: validTracks, tasks: validTasks };
}

export function downloadBoard(filename: string, content: string): void {
  const blob = new Blob([content], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `${filename}.${BOARD_FILE_EXTENSION}`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}

export function readBoardFile(file: File): Promise<BoardData | null> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(parseBoard(reader.result as string));
    };
    reader.onerror = () => {
      reject(reader.error);
    };
    reader.readAsText(file);
  });
}

interface SaveFilePickerOptions {
  suggestedName?: string;
  types?: { description?: string; accept: Record<string, string[]> }[];
}
interface SaveFileHandle {
  createWritable(): Promise<SaveFileWritable>;
}
interface SaveFileWritable {
  write(data: string): Promise<void>;
  close(): Promise<void>;
}
type ShowSaveFilePicker = (options?: SaveFilePickerOptions) => Promise<SaveFileHandle>;

export function isFileSystemAccessSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    typeof (window as { showSaveFilePicker?: unknown }).showSaveFilePicker ===
    'function'
  );
}

export async function saveBoardWithFilePicker(
  filename: string,
  content: string,
): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const picker = (
    window as unknown as { showSaveFilePicker?: ShowSaveFilePicker }
  ).showSaveFilePicker;
  if (!picker) return false;
  try {
    const handle = await picker({
      suggestedName: `${filename}.${BOARD_FILE_EXTENSION}`,
      types: [
        {
          description: 'JSON',
          accept: { 'application/json': ['.json'] },
        },
      ],
    });
    const writable = await handle.createWritable();
    await writable.write(content);
    await writable.close();
    return true;
  } catch (error) {
    if ((error as DOMException)?.name === 'AbortError') return false;
    console.error('Ошибка записи файла доски:', error);
    throw error;
  }
}