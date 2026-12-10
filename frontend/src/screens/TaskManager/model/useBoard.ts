import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { commitBoard, createHistory, redoBoard, undoBoard, type BoardHistory } from '../../../domain/board/history';
import type { BoardOperation, BoardState, BoardUpdate, SelectionData } from '../../../domain/board/types';
import {
  getDocumentKeys,
  getRegistry,
  isDocumentConfirmed,
  loadBoard,
  mutateRegistry,
  onDocumentConfirmed,
  onDocumentKeys,
  onRemoteRegistry,
  onRegistryPatched,
  onSyncError,
  saveBoard,
  type BoardLoadResult,
} from '../../../utils/boardRepository';
import { getSyncRevision, syncRemoteTouched } from '../../../utils/syncTransport';
import {
  createBoardEntry,
  DEFAULT_BOARD_ICON,
  DEFAULT_SELECTION_ICON,
  type BoardEntry,
  type RegistryData,
} from '../../../utils/registryCodec';
import type { ITask } from '../../../types/task';
import { createSelection, patchSelection, removeSelection } from '../../../domain/board/selectionCommands';
import { seedTypes } from '../../../utils/typeSeed';
import { seedAssignees } from '../../../utils/assigneeSeed';
import { loadBoardView, saveBoardView } from '../../../utils/boardViewStorage';

/** Мета доски: имя/иконка/цвет (правки вне истории содержимого). */
export interface BoardMetaPatch {
  name?: string;
  icon?: typeof DEFAULT_BOARD_ICON;
  color?: BoardEntry['color'];
}

const emptyContent = (): BoardState => ({
  tracks: [], tasks: [], tags: [], types: seedTypes(), assignees: seedAssignees(), selections: [],
});

export function useBoard() {
  // Доска грузится с сервера: до резолва экран не рисуется (гейт в
  // TaskManager), кэш служит только офлайн-фолбэком.
  const [loaded, setLoaded] = useState<BoardLoadResult | null>(null);
  const [history, setHistory] = useState<BoardHistory>(() => createHistory(emptyContent()));
  // История скоупится по каждой доске (контракт реестра v5): переключение
  // досок не выбрасывает undo.
  const historiesRef = useRef<Map<string, BoardHistory>>(new Map());
  const historyRef = useRef(history);
  const [storageError, setStorageError] = useState<unknown>(undefined);
  // Реестр досок (v5): мета досок и выборок активной доски.
  const [registry, setRegistry] = useState<RegistryData>(() => getRegistry());
  // Активная выборка («Вся доска» — пустая строка): вид пер-бордно —
  // при возврате на доску её выборка восстанавливается (dk_board_view).
  const [activeSelectionId, setActiveSelectionIdState] = useState('');
  const setActiveSelectionId = useCallback((id: string) => {
    setActiveSelectionIdState(id);
    saveBoardView(registry.activeBoardId, { selectionId: id || null });
  }, [registry.activeBoardId]);

  useEffect(() => {
    let stale = false;
    loadBoard().then((result) => {
      if (stale) return;
      setLoaded(result);
      setRegistry(result.registry);
      // Каждая доска получает собственную историю из содержимого реестра;
      // активная стартует выбранной.
      const histories = new Map<string, BoardHistory>();
      for (const board of result.registry.boards) {
        histories.set(board.id, createHistory({
          tracks: board.tracks, tasks: board.tasks, tags: board.tags,
          types: board.types, assignees: board.assignees, selections: board.selections,
        }));
      }
      historiesRef.current = histories;
      const active = histories.get(result.registry.activeBoardId) ?? histories.values().next().value;
      const next = active ?? createHistory(emptyContent());
      // historyRef должен перейти на загруженную доску вместе со стейтом:
      // иначе execute читает пустой реф и все команды — no-op.
      historyRef.current = next;
      setHistory(next);
      // Вид активной доски (выборка) восстанавливается из dk_board_view.
      setActiveSelectionIdState(loadBoardView(result.registry.activeBoardId).selectionId ?? '');
      // Подтверждённость на момент завершения загрузки; дальше её дополняет
      // подписка onDocumentConfirmed (эхо PUT).
      setServerSynced(isDocumentConfirmed());
      if (result.error) setStorageError(result.error);
    });
    return () => {
      stale = true;
    };
  }, []);

  // Ошибки фоновой синхронизации (PUT) приходят событиями: каждая новая
  // ошибка — отдельное значение, чтобы тост и баннер срабатывали снова.
  useEffect(
    () => onSyncError((error) => setStorageError(error)),
    [],
  );

  // Сервер подтвердил текущий документ (AC-006): только после этого deep
  // links имеют право решать «не найдено». Подтверждение приходит не только
  // загрузкой — эхо PUT подтверждает только что выданные ключи, поэтому
  // значение живое, а не из результата загрузки.
  const [serverSynced, setServerSynced] = useState(false);
  useEffect(
    () => onDocumentConfirmed(() => setServerSynced(isDocumentConfirmed())),
    [],
  );

  // Ключи deep links приходят эхом ответов PUT: реестр обновляется по id
  // (без undo-точек), React-состояние должно догнать его.
  useEffect(
    () => onRegistryPatched((next) => setRegistry(next)),
    [],
  );

  // Чужие правки (вкладка/другое устройство) приходят операциями синка:
  // содержимое каждой доски догоняет реестр, а вот undo-истории принадлежат
  // локальным операциям и сохраняются (undo откатывает только своё).
  useEffect(
    () => onRemoteRegistry((next) => {
      const histories = historiesRef.current;
      for (const entry of next.boards) {
        const content = {
          tracks: entry.tracks, tasks: entry.tasks, tags: entry.tags,
          types: entry.types, assignees: entry.assignees, selections: entry.selections,
        };
        const history = histories.get(entry.id);
        histories.set(entry.id, history ? { ...history, board: content } : createHistory(content));
      }
      for (const id of [...histories.keys()]) {
        if (!next.boards.some((entry) => entry.id === id)) histories.delete(id);
      }
      const current = histories.get(next.activeBoardId) ?? historyRef.current;
      historyRef.current = current;
      setHistory(current);
      setRegistry(next);
    }),
    [],
  );

  const persist = useCallback((next: BoardHistory, recover = false) => {
    const saved = saveBoard(next.board, recover);
    setStorageError(saved.ok ? undefined : saved.error);
    historyRef.current = next;
    historiesRef.current.set(getRegistry().activeBoardId, next);
    setHistory(next);
    setRegistry(getRegistry());
  }, []);

  const execute = useCallback((update: BoardUpdate, operation: BoardOperation, recover = false): boolean => {
    const current = historyRef.current;
    const next = commitBoard(current, update, operation, getSyncRevision());
    if (next === current) {
      if (recover) persist(next, true);
      return false;
    }
    persist(next, recover);
    return true;
  }, [persist]);

  const undo = useCallback(() => {
    const result = undoBoard(historyRef.current, syncRemoteTouched);
    if (!result) return null;
    persist(result.history);
    return result.operation;
  }, [persist]);
  const redo = useCallback(() => {
    const result = redoBoard(historyRef.current, syncRemoteTouched);
    if (!result) return null;
    persist(result.history);
    return result.operation;
  }, [persist]);
  const read = useCallback(() => historyRef.current.board, []);

  // Реестр досок/меты: правки мгновенно персистятся mutateRegistry (кэш +
  // PUT). Содержимое активной доски при этом уважает её историю: обновление
  // меты реестра не пересобирает накопленные undo.
  const applyMeta = useCallback((updater: (registry: RegistryData) => RegistryData) => {
    const next = mutateRegistry(updater);
    setRegistry(next);
  }, []);

  const syncHistoriesWithRegistry = useCallback((next: RegistryData) => {
    const histories = historiesRef.current;
    for (const board of next.boards) {
      if (!histories.has(board.id)) {
        histories.set(board.id, createHistory({
          tracks: board.tracks, tasks: board.tasks, tags: board.tags,
          types: board.types, assignees: board.assignees, selections: board.selections,
        }));
      }
    }
    for (const id of [...histories.keys()]) {
      if (!next.boards.some((board) => board.id === id)) histories.delete(id);
    }
  }, []);

  const createBoard = useCallback((name: string, meta: BoardMetaPatch = {}) => {
    const id = crypto.randomUUID();
    const next = mutateRegistry((current) => {
      const updated: RegistryData = {
        ...current,
        boards: [...current.boards, {
          ...createBoardEntry(id, name),
          ...meta.icon ? { icon: meta.icon } : { icon: DEFAULT_BOARD_ICON },
          ...meta.color ? { color: meta.color } : {},
          ...emptyContent(),
        }],
        activeBoardId: id,
      };
      syncHistoriesWithRegistry(updated);
      return updated;
    });
    setRegistry(next);
    // Созданная доска сразу активная: раскладка переходит на её пустую
    // историю (иначе на экране остаётся содержимое прежней доски при новом
    // имени — эталон показывает пустую доску).
    const created = historiesRef.current.get(id);
    if (created) {
      historyRef.current = created;
      setHistory(created);
    }
    setActiveSelectionIdState('');
  }, [mutateRegistry, syncHistoriesWithRegistry]);

  // Переключение доски: восстанавливает сохранённый вид новой доски
  // (у каждой доски свой набор выборок) и разворачивает её историю.
  const switchBoard = useCallback((id: string) => {
    const next = mutateRegistry((current) => (current.boards.some((entry) => entry.id === id)
      ? { ...current, activeBoardId: id }
      : current));
    setRegistry(next);
    setActiveSelectionIdState(loadBoardView(id).selectionId ?? '');
    const history = historiesRef.current.get(id);
    if (history) {
      historyRef.current = history;
      setHistory(history);
    }
  }, []);

  const updateBoardMeta = useCallback((id: string, patch: BoardMetaPatch) => {
    applyMeta((current) => ({
      ...current,
      boards: current.boards.map((entry) => {
        if (entry.id !== id) return entry;
        const updated = { ...entry, ...patch };
        return updated;
      }),
    }));
  }, [applyMeta]);

  // Последнюю доску удалить нельзя — меню показывает уведомление («Нельзя
  // удалить последнюю доску»), так что правило дублируется здесь.
  const deleteBoard = useCallback((id: string) => {
    let activateId = '';
    const next = mutateRegistry((current) => {
      if (current.boards.length <= 1) return current;
      const boards = current.boards.filter((entry) => entry.id !== id);
      activateId = current.activeBoardId === id ? boards[0].id : current.activeBoardId;
      return { ...current, boards, activeBoardId: activateId };
    });
    setRegistry(next);
    syncHistoriesWithRegistry(next);
    if (activateId) {
      setActiveSelectionIdState(loadBoardView(activateId).selectionId ?? '');
      const history = historiesRef.current.get(activateId);
      if (history) {
        historyRef.current = history;
        setHistory(history);
      }
    }
  }, [syncHistoriesWithRegistry]);

  /**
   * Импорт полного файла с метой: доска с таким именем (без учёта
   * регистра; из одноимённых — первая) заменяется целиком — мета из файла
   * побеждает, содержимое подменяется без undo-точки и история доски
   * сбрасывается. Совпадения нет — новая доска в конце списка, сразу
   * активная.
   */
  const importBoardRecord = useCallback((meta: BoardMetaPatch & { name: string }, content: BoardState) => {
    const name = meta.name.trim();
    let targetId = '';
    const next = mutateRegistry((current) => {
      const match = current.boards.find((entry) => entry.name.trim().toLowerCase() === name.toLowerCase());
      const metaFields = {
        ...(meta.icon ? { icon: meta.icon } : {}),
        ...(meta.color ? { color: meta.color } : {}),
      };
      if (match) {
        targetId = match.id;
        return {
          ...current,
          boards: current.boards.map((entry) => (entry.id === match.id
            ? { ...entry, name, ...metaFields, ...content }
            : entry)),
        };
      }
      targetId = crypto.randomUUID();
      return {
        ...current,
        boards: [...current.boards, {
          ...createBoardEntry(targetId, name), ...metaFields, ...content,
        }],
        activeBoardId: targetId,
      };
    });
    setRegistry(next);
    syncHistoriesWithRegistry(next);
    // Импорт вне undo: история получателя — ровно снимок файла, без прошлых
    // undo-точек; если получатель активен — раскладка переключается на неё.
    const fresh = createHistory(content);
    historiesRef.current.set(targetId, fresh);
    if (next.activeBoardId === targetId) {
      historyRef.current = fresh;
      setHistory(fresh);
      // Выборка из сохранённого вида переживает замену только если есть в файле.
      setActiveSelectionIdState((currentId) =>
        (content.selections?.some((item) => item.id === currentId) ? currentId : ''));
    }
    return targetId;
  }, [mutateRegistry, syncHistoriesWithRegistry]);

  // Выборки: содержимое доски проходит общую историю (операции undoable).
  const createBoardSelection = useCallback((name: string, meta: { icon?: SelectionData['icon']; color?: SelectionData['color'] } = {}) => {
    const id = crypto.randomUUID();
    const done = execute(createSelection({
      id, name,
      ...meta.icon ? { icon: meta.icon } : { icon: DEFAULT_SELECTION_ICON },
      ...meta.color ? { color: meta.color } : {},
      taskIds: [],
    }), 'createSelection');
    if (done) setActiveSelectionId(id);
    return done;
  }, [execute]);

  const updateBoardSelection = useCallback((id: string, patch: Partial<Omit<SelectionData, 'id' | 'taskIds'>>) => {
    return execute(patchSelection(id, patch), 'updateSelection');
  }, [execute]);

  const deleteBoardSelection = useCallback((id: string) => {
    const done = execute(removeSelection(id), 'removeSelection');
    if (done && activeSelectionId === id) setActiveSelectionId('');
    return done;
  }, [execute, activeSelectionId]);

  // Ключи deep links (code/number/key досок, key задач): собственность
  // сервера, приходят эхом PUT. Они держатся отдельно от содержимого доски:
  // ключи не создают undo-точек и не участвуют в истории (история их не
  // знает), но адрес задачи нужен и для только что сохранённой задачи.
  const [documentKeys, setDocumentKeys] = useState(() => getDocumentKeys());
  useEffect(
    () => onDocumentKeys(() => setDocumentKeys(getDocumentKeys())),
    [],
  );
  const keys = useMemo(() => {
    const boardKeyById = new Map<string, string>();
    const taskKeyById = new Map<string, string>();
    const boardByKey = new Map<string, BoardEntry>();
    const taskByKey = new Map<string, { task: ITask; boardId: string }>();
    for (const entry of registry.boards) {
      const key = entry.key ?? documentKeys.boards.get(entry.id)?.key;
      if (key) {
        boardKeyById.set(entry.id, key);
        boardByKey.set(key.toUpperCase(), entry);
      }
      for (const task of entry.tasks) {
        const taskKey = task.key ?? documentKeys.tasks.get(task.id);
        if (taskKey) {
          taskKeyById.set(task.id, taskKey);
          taskByKey.set(taskKey.toUpperCase(), { task, boardId: entry.id });
        }
      }
    }
    return { boardKeyById, taskKeyById, boardByKey, taskByKey };
  }, [registry, documentKeys]);

  const activeBoard: BoardEntry | null = registry.boards.find((entry) => entry.id === registry.activeBoardId) ?? registry.boards[0] ?? null;

  return { state: history.board, read, execute, undo, redo, storageError,
    loading: loaded === null,
    // Документ подтверждён сервером: только в этом режиме deep links имеют
    // право решать «не найдено» (AC-006), в офлайне и на заглушке нового
    // аккаунта они молчат.
    serverSynced,
    keys,
    registry,
    boards: registry.boards,
    activeBoardId: registry.activeBoardId,
    activeBoard,
    selections: activeBoard?.selections ?? [],
    activeSelectionId,
    setActiveSelectionId,
    createBoard,
    switchBoard,
    updateBoardMeta,
    deleteBoard,
    importBoardRecord,
    createSelection: createBoardSelection,
    updateSelection: updateBoardSelection,
    deleteSelection: deleteBoardSelection,
    canUndo: history.past.length > 0, canRedo: history.future.length > 0 };
}

export type BoardApi = ReturnType<typeof useBoard>;
