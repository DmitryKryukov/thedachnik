import { useCallback, useState } from 'react';
import type { TaskCut } from '../../../types/task';
import { loadBoardView, saveBoardView, type SelectionTab } from '../../../utils/boardViewStorage';
import * as settings from '../../../utils/settingsStorage';

const definitions = {
  altDuplicateEnabled: [settings.loadAltDuplicateEnabled, settings.saveAltDuplicateEnabled],
  shortcutDuplicateEnabled: [settings.loadShortcutDuplicateEnabled, settings.saveShortcutDuplicateEnabled],
  shiftMergeEnabled: [settings.loadShiftMergeEnabled, settings.saveShiftMergeEnabled],
  cmdAddEnabled: [settings.loadCmdAddEnabled, settings.saveCmdAddEnabled],
  cmdToggleEmptyCutsEnabled: [settings.loadCmdToggleEmptyCutsEnabled, settings.saveCmdToggleEmptyCutsEnabled],
  showEmptyCutSections: [settings.loadShowEmptyCutSections, settings.saveShowEmptyCutSections],
  showSeparators: [settings.loadShowSeparators, settings.saveShowSeparators],
  markCopyOnDuplicate: [settings.loadMarkCopyOnDuplicate, settings.saveMarkCopyOnDuplicate],
  saveTaskDraftOnClose: [settings.loadSaveTaskDraftOnClose, settings.saveSaveTaskDraftOnClose],
} as const;

export interface BoardPreferences {
  cut: TaskCut;
  hideCompleted: boolean;
  selectionTab: SelectionTab;
  altDuplicateEnabled: boolean;
  shortcutDuplicateEnabled: boolean;
  shiftMergeEnabled: boolean;
  cmdAddEnabled: boolean;
  showEmptyCutSections: boolean;
  cmdToggleEmptyCutsEnabled: boolean;
  showSeparators: boolean;
  markCopyOnDuplicate: boolean;
  saveTaskDraftOnClose: boolean;
}

interface ViewState {
  boardId: string;
  cut: TaskCut;
  hideCompleted: boolean;
  selectionTab: SelectionTab;
  emptyCutOverride: boolean | null;
}

function loadView(boardId: string): ViewState {
  const prefs = loadBoardView(boardId);
  return {
    boardId,
    cut: prefs.cut ?? 'track',
    hideCompleted: prefs.hideCompleted ?? false,
    selectionTab: prefs.selectionTab ?? 'scope',
    emptyCutOverride: null,
  };
}

/**
 * Настройки доски: разрез, скрытие завершённых и вкладка выборки —
 * раздельно на каждую доску (переключение доски не сбрасывает вид),
 * остальные тумблеры — глобальные.
 */
export function useBoardPreferences(boardId: string) {
  const [view, setView] = useState<ViewState>(() => loadView(boardId));
  // Смена доски перечитывает вид без кадра с видом предыдущей доски
  // (state пересчитывается во время рендера, а не в эффекте).
  if (view.boardId !== boardId) setView(loadView(boardId));
  const [globals, setGlobals] = useState(() => ({
    altDuplicateEnabled: definitions.altDuplicateEnabled[0](),
    shortcutDuplicateEnabled: definitions.shortcutDuplicateEnabled[0](),
    shiftMergeEnabled: definitions.shiftMergeEnabled[0](),
    cmdAddEnabled: definitions.cmdAddEnabled[0](),
    showEmptyCutSections: definitions.showEmptyCutSections[0](),
    cmdToggleEmptyCutsEnabled: definitions.cmdToggleEmptyCutsEnabled[0](),
    showSeparators: definitions.showSeparators[0](),
    markCopyOnDuplicate: definitions.markCopyOnDuplicate[0](),
    saveTaskDraftOnClose: definitions.saveTaskDraftOnClose[0](),
  }));

  const values: BoardPreferences = {
    cut: view.cut,
    hideCompleted: view.hideCompleted,
    selectionTab: view.selectionTab,
    ...globals,
  };

  const set = useCallback(<K extends keyof BoardPreferences>(key: K, value: BoardPreferences[K]) => {
    if (key === 'cut' || key === 'hideCompleted' || key === 'selectionTab') {
      saveBoardView(boardId, { [key]: value });
      setView((previous) => ({ ...previous, boardId, [key]: value, emptyCutOverride: null }));
      return;
    }
    setGlobals((previous) => ({ ...previous, [key]: value }));
    // Смена настройки показа пустых (или свитча жеста) сбрасывает временный
    // Cmd-режим: иначе override переживёт смену базовой настройки.
    if (key === 'showEmptyCutSections' || key === 'cmdToggleEmptyCutsEnabled') {
      setView((previous) => ({ ...previous, emptyCutOverride: null }));
    }
    (definitions[key as keyof typeof definitions][1] as (value: boolean) => void)(value as boolean);
  }, [boardId]);

  const selectCut = useCallback((cut: TaskCut, metaKey = false) => {
    setView((previous) => {
      const current = cut === previous.cut ? previous.emptyCutOverride ?? globals.showEmptyCutSections : globals.showEmptyCutSections;
      const nextOverride = metaKey && globals.cmdToggleEmptyCutsEnabled && cut !== 'track' ? !current : null;
      if (previous.cut === cut && nextOverride === previous.emptyCutOverride) return previous;
      saveBoardView(boardId, { cut });
      return { ...previous, boardId, cut, emptyCutOverride: nextOverride };
    });
  }, [boardId, globals.showEmptyCutSections, globals.cmdToggleEmptyCutsEnabled]);

  return { values, set, selectCut,
    showEmptyCutSections: view.emptyCutOverride ?? globals.showEmptyCutSections };
}
