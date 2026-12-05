export interface CutSection {
  /** Encoded field value or the dedicated CUT_NONE_KEY. */
  key: string;
  /** Display label; entity sections preserve their canonical spelling. */
  title: string;
  /** Секция-сепаратор: линия в потоке колонок, значений и задач не имеет. */
  separator?: true;
}

export type CutLabelKey = 'cut.withoutAssignee' | 'cut.withoutTags' | 'cut.withoutType';
export type CutTranslate = (key: CutLabelKey) => string;
