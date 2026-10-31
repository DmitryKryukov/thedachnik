import { useCallback } from 'react';
import type { BoardApi } from './useBoard';
import { useToast } from '../../../components/Toast/ToastContext';
import { useTranslation } from '../../../i18n/LangContext';
import { boardCommands } from '../../../domain/board/trackCommands';
import { downloadBoard, readBoardFileDetailed, serializeBoard } from '../../../utils/boardStorage';
import { exportableBoard } from './boardSelectors';

export function useBoardTransfer(board: BoardApi) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { read, execute } = board;
  const exportBoard = useCallback(() => {
    const current = exportableBoard(read());
    downloadBoard('Thedachnik', serializeBoard(current.tracks, current.tasks, current.tags, current.types, current.assignees));
  }, [read]);
  const importBoard = useCallback((file: File) => {
    void readBoardFileDetailed(file).then((result) => {
      if (!result.ok) {
        const code = result.issues[0]?.code;
        const detail = code === 'version' ? 'toast.importVersionError'
          : code === 'duplicate-id' ? 'toast.importDuplicateError'
          : code === 'track-reference' ? 'toast.importReferenceError' : null;
        showToast(t('toast.importError'), { kind: 'error', detail: detail ? t(detail) : undefined });
        return;
      }
      execute(boardCommands.replace(exportableBoard(result.board)), 'importBoard', true);
      showToast(t('toast.boardImported'), { kind: 'imported' });
    }).catch(() => showToast(t('toast.importError'), { kind: 'error' }));
  }, [execute, showToast, t]);
  return { exportBoard, importBoard };
}
