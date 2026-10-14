import type { ComponentType, SVGProps } from 'react';
import { TrackIcon } from '../../types/track';
import {
  IconCalendar,
  IconCase,
  IconCodeBlock,
  IconCrossCircle,
  IconFire,
  IconFlag,
  IconFlask,
  IconFolder,
  IconPause,
  IconPencil,
  IconPlay,
  IconRocket,
  IconSignal,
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
};