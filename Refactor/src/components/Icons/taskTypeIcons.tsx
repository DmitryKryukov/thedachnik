import type { ComponentType, SVGProps } from 'react';
import { TaskType } from '../../types/task';
import { IconShapeRhombus } from './index';

export const taskTypeIcons: Record<TaskType, ComponentType<SVGProps<SVGSVGElement>>> = {
  'new-component': IconShapeRhombus,
  improvement: IconShapeRhombus,
  tokens: IconShapeRhombus,
  docs: IconShapeRhombus,
  epic: IconShapeRhombus,
  other: IconShapeRhombus,
};