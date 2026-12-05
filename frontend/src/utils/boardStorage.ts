import { ITask } from '../types/task';
import { ITrack } from '../types/track';
import { ITag } from '../types/tag';
import { IType } from '../types/type';
import { IAssignee } from '../types/assignee';
import type { SelectionData } from '../domain/board/types';
import { BOARD_VERSION, decodeBoardDocument, type BoardData, type BoardFragment, type BoardMetaFile, type BoardParseResult } from './boardCodec';

export type { BoardData, BoardFragment, BoardIssue, BoardMetaFile, BoardParseResult } from './boardCodec';

export const BOARD_FILE_EXTENSION = 'json';

/** Поля `fragment` и `meta` пишутся, только когда переданы: снимок хранилища их не несёт. */
export function serializeBoard(tracks: ITrack[], tasks: ITask[], tags: ITag[] = [], types: IType[] = [],
  assignees: IAssignee[] = [], fragment?: BoardFragment, selections: SelectionData[] = [], meta?: BoardMetaFile): string {
  const data: BoardData = { version: BOARD_VERSION, tracks, tasks, tags, types, assignees,
    ...(selections.length ? { selections } : {}),
    ...(fragment ? { fragment } : {}),
    ...(meta ? { meta } : {}) };
  return JSON.stringify(data, null, 2);
}

export function parseBoardDetailed(raw: string): BoardParseResult {
  try {
    return decodeBoardDocument(JSON.parse(raw));
  } catch {
    return { ok: false, issues: [{ code: 'json', path: '', message: 'Не удалось разобрать JSON доски' }] };
  }
}

export function parseBoard(raw: string): BoardData | null {
  const result = parseBoardDetailed(raw);
  if (result.ok) return result.board;
  console.error('Не удалось загрузить доску:', result.issues);
  return null;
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

export function readBoardFileDetailed(file: File): Promise<BoardParseResult> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      resolve(parseBoardDetailed(reader.result as string));
    };
    reader.onerror = () => {
      reject(reader.error);
    };
    reader.readAsText(file);
  });
}

export async function readBoardFile(file: File): Promise<BoardData | null> {
  const result = await readBoardFileDetailed(file);
  return result.ok ? result.board : null;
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
