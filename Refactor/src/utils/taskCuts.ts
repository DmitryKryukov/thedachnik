// Compatibility entry point. Pure cut responsibilities live in domain/cuts.
export type { CutSection, CutLabelKey, CutTranslate } from '../domain/cuts/types';
export {
  CUT_NONE_KEY, tagSectionKey, tagSectionValue, typeSectionKey, typeSectionValue,
  assigneeSectionKey, assigneeSectionValue, cutSectionValue, cutSectionKeysEqual,
  SEPARATOR_SECTION_PREFIX, separatorSectionKey, separatorSectionValue,
  isSeparatorSectionKey, canonicalSectionKey,
} from '../domain/cuts/keys';
export { matchesCut } from '../domain/cuts/membership';
export { buildCutSections } from '../domain/cuts/sections';
export { buildCutInstances, buildCutTotals } from '../domain/cuts/selectors';
export { changeCutValue, applyCutMove, applyCutDuplicate, applyCutAddValue } from '../domain/cuts/operations';
export { trackSortComparators, applySortInSection } from '../domain/cuts/sorting';
