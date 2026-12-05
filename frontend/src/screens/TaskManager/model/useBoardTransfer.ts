import { useCallback } from 'react';
import type { BoardApi } from './useBoard';
import { useToast } from '../../../components/Toast/ToastContext';
import { useTranslation } from '../../../i18n/LangContext';
import { boardCommands } from '../../../domain/board/trackCommands';
import { importFragment } from '../../../domain/board/fragmentImport';
import { downloadBoard, readBoardFileDetailed, serializeBoard } from '../../../utils/boardStorage';
import { sanitizeFilename, exportBoardFileName } from '../../../utils/filename';
import { buildColumnFragment, buildNoneFragment, buildTaskFragment,
  type BoardFragmentFile, type ColumnExportKind } from '../../../utils/boardFragment';
import { exportableBoard } from './boardSelectors';
import type { ITask, TaskCut } from '../../../types/task';

export function useBoardTransfer(board: BoardApi) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { read, execute } = board;
  const exportBoard = useCallback(() => {
    const current = exportableBoard(read());
    const active = board.activeBoard;
    // Мета доски (имя/иконка/цвет) едет в файле полного экспорта: файл с
    // метой при импорте матчит доску по имени. Имя файла — транслит имени.
    const meta = active
      ? { name: active.name,
        ...(active.icon ? { icon: active.icon } : {}),
        ...(active.color ? { color: active.color } : {}) }
      : undefined;
    downloadBoard(exportBoardFileName(active?.name ?? ''),
      serializeBoard(current.tracks, current.tasks, current.tags, current.types, current.assignees,
        'board', current.selections, meta));
  }, [read, board.activeBoard]);
  const downloadFragment = useCallback((file: BoardFragmentFile, filename: string) => {
    downloadBoard(sanitizeFilename(filename),
      serializeBoard(file.tracks, file.tasks, file.tags, file.types, file.assignees, file.fragment, file.selections));
  }, []);
  const exportTask = useCallback((task: ITask) => {
    const file = buildTaskFragment(exportableBoard(read()), task.id);
    if (file) downloadFragment(file, task.title);
  }, [read, downloadFragment]);
  const exportColumn = useCallback((kind: ColumnExportKind, entityId: string) => {
    const current = exportableBoard(read());
    const file = buildColumnFragment(current, kind, entityId);
    if (!file) return;
    const name = kind === 'track'
      ? current.tracks.find((track) => track.id === entityId)?.name
      : kind === 'assignee'
        ? current.assignees.find((assignee) => assignee.id === entityId)?.name
        : entityId;
    if (name) downloadFragment(file, name);
  }, [read, downloadFragment]);
  const exportNone = useCallback((cut: TaskCut) => {
    if (cut === 'track') return;
    const file = buildNoneFragment(exportableBoard(read()), cut);
    const name = cut === 'tag' ? t('cut.withoutTags') : cut === 'type' ? t('cut.withoutType') : t('cut.withoutAssignee');
    downloadFragment(file, name);
  }, [read, downloadFragment, t]);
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
      const { fragment, board: fileBoard } = result;
      if (fragment === 'board') {
        const content = exportableBoard({ ...fileBoard, selections: fileBoard.selections ?? [] });
        const meta = fileBoard.meta;
        if (meta) {
          // Файл с метой: замена доски по имени (без учёта регистра, из
          // одноимённых — первой) или создание новой доски сразу активной.
          // Замена — без undo-точки (мета+содержимое целиком).
          board.importBoardRecord({
            name: meta.name,
            ...(meta.icon ? { icon: meta.icon } : {}),
            ...(meta.color ? { color: meta.color } : {}),
          }, content);
          showToast(t('toast.boardImported'), { kind: 'imported' });
          return;
        }
        // Файл без меты (v4 и старше) — прежняя семантика замены активной
        // доски с undo.
        execute(boardCommands.replace(content), 'importBoard', true);
        showToast(t('toast.boardImported'), { kind: 'imported' });
        return;
      }
      const imported = execute(importFragment(fileBoard, fragment),
        fragment === 'task' ? 'importTask' : 'importColumn', true);
      if (imported) {
        showToast(t(fragment === 'task' ? 'toast.taskImported' : 'toast.columnImported'), { kind: 'imported' });
      } else {
        showToast(t('toast.importError'), { kind: 'error' });
      }
    }).catch(() => showToast(t('toast.importError'), { kind: 'error' }));
  }, [board, execute, showToast, t]);
  return { exportBoard, exportTask, exportColumn, exportNone, importBoard };
}
