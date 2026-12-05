import { useCallback, useState } from 'react';
import type { TaskStatus } from '../../../types/task';
import { loadBoardView, saveBoardView } from '../../../utils/boardViewStorage';

interface QueryState {
  boardId: string;
  searchValue: string;
  status: TaskStatus | '';
}

function loadQuery(boardId: string): QueryState {
  const prefs = loadBoardView(boardId);
  return {
    boardId,
    searchValue: prefs.searchQuery ?? '',
    status: prefs.status ?? '',
  };
}

/**
 * Поиск и фильтр статуса — вид доски, раздельный на каждую доску:
 * переключение возвращает доску с её поиском/фильтром.
 */
export function useBoardQuery(boardId: string) {
  const [state, setState] = useState<QueryState>(() => loadQuery(boardId));
  if (state.boardId !== boardId) setState(loadQuery(boardId));

  const setSearchValue = useCallback((searchValue: string) => {
    saveBoardView(boardId, { searchQuery: searchValue });
    setState((previous) => ({ ...previous, boardId, searchValue }));
  }, [boardId]);

  const setStatus = useCallback((status: TaskStatus | '') => {
    saveBoardView(boardId, { status });
    setState((previous) => ({ ...previous, boardId, status }));
  }, [boardId]);

  return {
    searchValue: state.searchValue,
    status: state.status,
    setSearchValue,
    setStatus,
  };
}
