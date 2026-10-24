import type { ComponentType, SVGProps } from 'react';
import { TrackIcon } from '../../types/track';
import {
  IconCalendar,
  IconCase,
  IconBugFill,
  IconCodeBlock,
  IconCrossCircle,
  IconDocs,
  IconEpic,
  IconFire,
  IconFlag,
  IconFlask,
  IconFolder,
  IconImprovement,
  IconOther,
  IconPause,
  IconPencil,
  IconPlay,
  IconRocket,
  IconShapeRhombusFill,
  IconSignal,
  IconTokens,
} from './index';

export const trackIconComponents: Record<
  TrackIcon,
  ComponentType<SVGProps<SVGSVGElement>>
> = {
  folder: IconFolder,
  calendar: IconCalendar,
  case: IconCase,
  flask: IconFlask,
  pencil: IconPencil,
  signal: IconSignal,
  'code-block': IconCodeBlock,
  rocket: IconRocket,
  fire: IconFire,
  flag: IconFlag,
  cross: IconCrossCircle,
  pause: IconPause,
  play: IconPlay,
  'bug-fill': IconBugFill,
  // Иконки типов задач — те же компоненты, что в типе задачи.
  'new-component': IconShapeRhombusFill,
  improvement: IconImprovement,
  tokens: IconTokens,
  docs: IconDocs,
  epic: IconEpic,
  other: IconOther,
};