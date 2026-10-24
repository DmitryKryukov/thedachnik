import type { TaskType } from '../../types/task';

export interface CutSection {
  /** Encoded field value or the dedicated CUT_NONE_KEY. */
  key: string;
  /** Display label; tag sections preserve their first original spelling. */
  title: string;
}

export type CutLabelKey = 'cut.withoutAssignee' | 'cut.withoutTags' | 'cut.withoutType' | `type.${TaskType}`;
export type CutTranslate = (key: CutLabelKey) => string;
