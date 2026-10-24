import { useMemo } from 'react';
import type { BoardState } from '../../../domain/board/types';
import type { BoardPreferences } from './useBoardPreferences';
import { TaskStatus, type ITask } from '../../../types/task';
import { useTranslation } from '../../../i18n/LangContext';
import { buildCutInstances, buildCutSections, buildCutTotals } from '../../../utils/taskCuts';
import { CUT_NONE_KEY } from '../../../domain/cuts/keys';
import { matchesSearchQuery } from '../../../utils/taskSearch';
import { activeBoardTasks } from './boardSelectors';

export function useBoardView(board: BoardState, preferences: BoardPreferences, query: string, status: TaskStatus | '') {
  const { t } = useTranslation();
  const activeTracks = useMemo(() => board.tracks.filter((track) => !track.archived), [board.tracks]);
  // A persisted alternative view must not hide the only way to create a track
  // on an empty board. Keep the preference for when the board has data again.
  const cut = activeTracks.length ? preferences.cut : 'track';
  const activeTasks = useMemo(() => activeBoardTasks(board), [board]);
  const filteredTasks = useMemo(() => activeTasks.filter((task) =>
    matchesSearchQuery(task, query, t) && (!status || task.status === status) &&
    (!preferences.hideCompleted || task.status !== TaskStatus.Closed)),
  [activeTasks, query, status, preferences.hideCompleted, t]);
  const tasksByTrack = useMemo(() => {
    const result = new Map<string, ITask[]>();
    for (const track of activeTracks) result.set(track.id, []);
    for (const task of filteredTasks) result.get(task.trackId)?.push(task);
    return result;
  }, [activeTracks, filteredTasks]);
  const totalTasksByTrack = useMemo(() => {
    const result = new Map<string, number>();
    for (const task of activeTasks) result.set(task.trackId, (result.get(task.trackId) ?? 0) + 1);
    return result;
  }, [activeTasks]);
  const cutSections = useMemo(() => buildCutSections(cut, board.tracks, activeTasks, t, board.tags), [cut, board.tracks, activeTasks, t, board.tags]);
  const eligible = useMemo(() => new Set(activeTracks.filter((track) => !track.excludedFromCuts).map((track) => track.id)), [activeTracks]);
  const cutTasks = useMemo(() => activeTasks.filter((task) => eligible.has(task.trackId)), [activeTasks, eligible]);
  const cutFilteredTasks = useMemo(() => filteredTasks.filter((task) => eligible.has(task.trackId)), [filteredTasks, eligible]);
  const cutInstances = useMemo(() => buildCutInstances(cut, cutSections, cutFilteredTasks), [cut, cutSections, cutFilteredTasks]);
  const cutTotals = useMemo(() => buildCutTotals(cut, cutSections, cutTasks), [cut, cutSections, cutTasks]);
  // Секция «Без …» видима всегда, даже пустая: настройка показа пустых
  // колонок (и временный Cmd-режим) скрывает только содержательные секции.
  const visibleCutSections = useMemo(() => preferences.showEmptyCutSections ? cutSections :
    cutSections.filter((section) => section.key === CUT_NONE_KEY ||
      (cutInstances.get(section.key)?.length ?? 0) > 0),
  [preferences.showEmptyCutSections, cutSections, cutInstances]);

  return { cut, activeTracks, activeTasks, tags: board.tags.filter((tag) => !tag.archived),
    tasksByTrack, totalTasksByTrack, cutSections, cutInstances, cutTotals,
    visibleCutSections, emptyMessage: t(query.trim() ? 'empty.notFound' : 'empty.none') };
}

export type BoardView = ReturnType<typeof useBoardView>;
