import { useCallback, useState } from 'react';
import type { TaskCut } from '../../../types/task';
import { loadTaskCut, saveTaskCut, loadHideCompleted, saveHideCompleted } from '../../../utils/cutStorage';
import { loadSelectionTab, saveSelectionTab, type SelectionTab } from '../../../utils/selectionStorage';
import * as settings from '../../../utils/settingsStorage';

const definitions = {
  cut: [loadTaskCut, saveTaskCut],
  hideCompleted: [loadHideCompleted, saveHideCompleted],
  selectionTab: [loadSelectionTab, saveSelectionTab],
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

export function useBoardPreferences() {
  const [state, setState] = useState<{ values: BoardPreferences; emptyCutOverride: boolean | null }>(() => ({
    values: {
      cut: definitions.cut[0](), hideCompleted: definitions.hideCompleted[0](),
      selectionTab: definitions.selectionTab[0](),
      altDuplicateEnabled: definitions.altDuplicateEnabled[0](),
      shortcutDuplicateEnabled: definitions.shortcutDuplicateEnabled[0](),
      shiftMergeEnabled: definitions.shiftMergeEnabled[0](), cmdAddEnabled: definitions.cmdAddEnabled[0](),
      showEmptyCutSections: definitions.showEmptyCutSections[0](),
      cmdToggleEmptyCutsEnabled: definitions.cmdToggleEmptyCutsEnabled[0](),
      showSeparators: definitions.showSeparators[0](),
      markCopyOnDuplicate: definitions.markCopyOnDuplicate[0](), saveTaskDraftOnClose: definitions.saveTaskDraftOnClose[0](),
    },
    emptyCutOverride: null,
  }));
  const set = useCallback(<K extends keyof BoardPreferences>(key: K, value: BoardPreferences[K]) => {
    setState((previous) => ({
      values: { ...previous.values, [key]: value },
      emptyCutOverride: ['cut', 'showEmptyCutSections', 'cmdToggleEmptyCutsEnabled'].includes(key) ? null : previous.emptyCutOverride,
    }));
    if (key === 'cut') saveTaskCut(value as TaskCut);
    else if (key === 'selectionTab') saveSelectionTab(value as SelectionTab);
    else (definitions[key][1] as (value: boolean) => void)(value as boolean);
  }, []);
  const selectCut = useCallback((cut: TaskCut, metaKey = false) => {
    setState((previous) => {
      const { values, emptyCutOverride } = previous;
      const current = cut === values.cut ? emptyCutOverride ?? values.showEmptyCutSections : values.showEmptyCutSections;
      const nextOverride = metaKey && values.cmdToggleEmptyCutsEnabled && cut !== 'track' ? !current : null;
      if (values.cut === cut && nextOverride === emptyCutOverride) return previous;
      return { values: { ...values, cut }, emptyCutOverride: nextOverride };
    });
    saveTaskCut(cut);
  }, []);
  return { values: state.values, set, selectCut,
    showEmptyCutSections: state.emptyCutOverride ?? state.values.showEmptyCutSections };
}
