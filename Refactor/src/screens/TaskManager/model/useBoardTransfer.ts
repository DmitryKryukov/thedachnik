import { useCallback } from 'react';
import type { BoardApi } from './useBoard';
import { useToast } from '../../../components/Toast/ToastContext';
import { useTranslation } from '../../../i18n/LangContext';
import { boardCommands } from '../../../domain/board/trackCommands';
import { downloadBoard, isFileSystemAccessSupported, readBoardFileDetailed, saveBoardWithFilePicker, serializeBoard } from '../../../utils/boardStorage';
import { exportableBoard } from './boardSelectors';

export function useBoardTransfer(board: BoardApi) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { read, execute } = board;
  const exportBoard = useCallback(() => {
    const current = exportableBoard(read());
    downloadBoard('Thedachnik', serializeBoard(current.tracks, current.tasks, current.tags));
  }, [read]);
  const importBoard = useCallback((file: File) => {
    void readBoardFileDetailed(file).then((result) => {
      if (!result.ok) {
        const code = result.issues[0]?.code;
        const message = code === 'version' ? 'toast.importVersionError'
          : code === 'duplicate-id' ? 'toast.importDuplicateError'
          : code === 'track-reference' ? 'toast.importReferenceError' : 'toast.importError';
        showToast(t(message));
        return;
      }
      execute(boardCommands.replace(exportableBoard(result.board)), 'importBoard', true);
      showToast(t('toast.boardImported'));
    }).catch(() => showToast(t('toast.importError')));
  }, [execute, showToast, t]);
  const exportReserve = useCallback(async () => {
    const current = exportableBoard(read());
    const track = current.tracks.find((item) => item.name === 'Резерв');
    if (!track) { showToast(t('toast.reserveNotFound')); return; }
    const tasks = current.tasks.filter((task) => task.trackId === track.id);
    // Справочник резерва — только теги его задач, без архивных.
    const used = new Set(tasks.flatMap((task) => task.tags ?? []).map((tag) => tag.toLowerCase()));
    const content = serializeBoard([track], tasks,
      current.tags.filter((tag) => !tag.archived && used.has(tag.name.toLowerCase())));
    if (!isFileSystemAccessSupported()) {
      downloadBoard('Rezerv', content); showToast(t('toast.downloadHint')); return;
    }
    try {
      if (await saveBoardWithFilePicker('Rezerv', content)) showToast(t('toast.reserveExported'));
    } catch { showToast(t('toast.reserveExportError')); }
  }, [read, showToast, t]);
  return { exportBoard, importBoard, exportReserve };
}
