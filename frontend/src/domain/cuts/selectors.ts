import type { ITask, TaskCut } from '../../types/task';
import { canonicalSectionKey } from './keys';
import { taskSectionKeys } from './membership';
import type { CutSection } from './types';

function sectionAliases(cut: TaskCut, sections: CutSection[]): Map<string, string[]> {
  const aliases = new Map<string, string[]>();
  for (const section of sections) {
    const key = canonicalSectionKey(cut, section.key);
    const existing = aliases.get(key) ?? [];
    if (!existing.includes(section.key)) existing.push(section.key);
    aliases.set(key, existing);
  }
  return aliases;
}

// Several live instances of one task belong to separate membership buckets.
export function buildCutInstances(
  cut: TaskCut,
  sections: CutSection[],
  tasks: ITask[],
): Map<string, ITask[]> {
  const map = new Map<string, ITask[]>(sections.map(({ key }) => [key, []]));
  const aliases = sectionAliases(cut, sections);
  for (const task of tasks) {
    for (const key of taskSectionKeys(task, cut)) {
      for (const sectionKey of aliases.get(key) ?? []) map.get(sectionKey)!.push(task);
    }
  }
  return map;
}

// Totals use the unfiltered task collection but the same membership contract.
export function buildCutTotals(
  cut: TaskCut,
  sections: CutSection[],
  activeTasks: ITask[],
): Map<string, number> {
  const map = new Map<string, number>(sections.map(({ key }) => [key, 0]));
  const aliases = sectionAliases(cut, sections);
  for (const task of activeTasks) {
    for (const key of taskSectionKeys(task, cut)) {
      for (const sectionKey of aliases.get(key) ?? []) map.set(sectionKey, map.get(sectionKey)! + 1);
    }
  }
  return map;
}

