import type { ComponentType, SVGProps } from 'react';
import { TaskType } from '../../types/task';
import {
  IconCross,
  IconPlus,
  IconSearch,
  IconSettings,
  IconSun,
  IconTrackAdd,
} from './index';

export const taskTypeIcons: Record<TaskType, ComponentType<SVGProps<SVGSVGElement>>> = {
  'new-component': IconPlus,
  improvement: IconSettings,
  tokens: IconSun,
  docs: IconSearch,
  epic: IconTrackAdd,
  other: IconCross,
};