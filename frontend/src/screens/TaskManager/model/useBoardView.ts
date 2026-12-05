import { useMemo } from 'react';
import type { BoardState } from '../../../domain/board/types';
import type { BoardPreferences } from './useBoardPreferences';
import { TaskStatus, type ITask } from '../../../types/task';
import { useTranslation } from '../../../i18n/LangContext';
import { buildCutInstances, buildCutSections, buildCutTotals } from '../../../utils/taskCuts';
import { CUT_NONE_KEY } from '../../../domain/cuts/keys';
import { matchesSearchQuery } from '../../../utils/taskSearch';
import { activeBoardTasks } from './boardSelectors';

export function useBoardView(board: BoardState, preferences: BoardPreferences, query: string, status: TaskStatus | '',
  scopeIds: ReadonlySet<string> | null = null) {
  const { t } = useTranslation();
  const activeTracks = useMemo(() => board.tracks.filter((track) => !track.archived), [board.tracks]);
  // Контентные треки — треки-колонки: сепараторы доску не делают непустой
  // (панелька разрезов прозрачна, диалог создания задач ведёт в модалку
  // трека), но рендерятся в ленте.
  const contentTracks = useMemo(() => activeTracks.filter((track) => !track.separator), [activeTracks]);
  // A persisted alternative view must not hide the only way to create a track
  // on an empty board. Keep the preference for when the board has data again.
  const cut = contentTracks.length ? preferences.cut : 'track';
  const activeTasks = useMemo(() => activeBoardTasks(board), [board]);
  // Вкладка «Задачи» у выборки показывает только её состав (эталон
  // ноябрьской сборки): остальное остаётся в «Плане» и в «Планировать скоуп».
  const filteredTasks = useMemo(() => activeTasks.filter((task) =>
    (!scopeIds || scopeIds.has(task.id)) &&
    matchesSearchQuery(task, query, t, board.assignees ?? []) && (!status || task.status === status) &&
    (!preferences.hideCompleted || task.status !== TaskStatus.Closed)),
  [activeTasks, scopeIds, query, status, preferences.hideCompleted, t, board.assignees]);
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
  const cutSections = useMemo(() => buildCutSections(cut, board.tracks, t, board.tags, board.types, board.assignees ?? []), [cut, board.tracks, t, board.tags, board.types, board.assignees]);
  const eligible = useMemo(() => new Set(activeTracks.filter((track) => !track.excludedFromCuts).map((track) => track.id)), [activeTracks]);
  const cutTasks = useMemo(() => activeTasks.filter((task) => eligible.has(task.trackId)), [activeTasks, eligible]);
  const cutFilteredTasks = useMemo(() => filteredTasks.filter((task) => eligible.has(task.trackId)), [filteredTasks, eligible]);
  const cutInstances = useMemo(() => buildCutInstances(cut, cutSections, cutFilteredTasks), [cut, cutSections, cutFilteredTasks]);
  const cutTotals = useMemo(() => buildCutTotals(cut, cutSections, cutTasks), [cut, cutSections, cutTasks]);
  // Секция «Без …» видима всегда, даже пустая: настройка показа пустых
  // колонок (и временный Cmd-режим) скрывает только содержательные секции.
  // Линии-сепараторы — пустые колонки: скрываются настройкой показа пустых
  // колонок и настройкой «Показывать сепараторы». Типы и исполнители
  // линий не отдают вовсе: линии выводятся только в ленте треков и в
  // разрезе тегов.
  const visibleCutSections = useMemo(() => {
    let sections = cutSections;
    // Настройка «Показывать сепараторы»: выкл = линии не рендерятся вовсе.
    if (!preferences.showSeparators) sections = sections.filter((section) => !section.separator);
    // Сепараторы рендерятся во всех разрезах как колонки своего разреза.
    // Настройка показа пустых колонок их не скрывает — линии остаются.
    if (!preferences.showEmptyCutSections) sections = sections.filter((section) =>
      section.separator || section.key === CUT_NONE_KEY || (cutInstances.get(section.key)?.length ?? 0) > 0);
    return sections;
  }, [cut, preferences.showSeparators, preferences.showEmptyCutSections, cutSections, cutInstances]);
  // Лента «по трекам»: линии-сепараторы скрываются только настройкой
  // «Показывать сепараторы» (показ пустых колонок их не трогает).
  const renderTracks = useMemo(() => (!preferences.showSeparators) ?
    activeTracks.filter((track) => !track.separator) : activeTracks,
  [preferences.showSeparators, activeTracks]);

  return { cut, activeTracks, renderTracks, contentTracks, activeTasks, filteredTasks, tags: board.tags.filter((tag) => !tag.archived),
    types: board.types.filter((type) => !type.archived),
    assignees: (board.assignees ?? []).filter((assignee) => !assignee.archived),
    tasksByTrack, totalTasksByTrack, cutSections, cutInstances, cutTotals,
    visibleCutSections, emptyMessage: t(query.trim() ? 'empty.notFound' : 'empty.none') };
}

export type BoardView = ReturnType<typeof useBoardView>;
