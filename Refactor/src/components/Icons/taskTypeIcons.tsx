import type { ComponentType, SVGProps } from 'react';
import { TaskType } from '../../types/task';
import { IconDocs, IconEpic, IconImprovement, IconOther, IconShapeRhombusFill, IconTokens } from './index';

export const taskTypeIcons: Record<TaskType, ComponentType<SVGProps<SVGSVGElement>>> = {
  'new-component': IconShapeRhombusFill,
  improvement: IconImprovement,
  tokens: IconTokens,
  docs: IconDocs,
  epic: IconEpic,
  other: IconOther,
};