import type { ComponentType, SVGProps } from 'react';
import { TrackIcon } from '../../types/track';
import {
  IconCase,
  IconCodeBlock,
  IconFire,
  IconFlag,
  IconFlask,
  IconFolder,
  IconPencil,
  IconRocket,
  IconSignal,
} from './index';

export const trackIconComponents: Record<
  TrackIcon,
  ComponentType<SVGProps<SVGSVGElement>>
> = {
  folder: IconFolder,
  case: IconCase,
  flask: IconFlask,
  pencil: IconPencil,
  signal: IconSignal,
  'code-block': IconCodeBlock,
  rocket: IconRocket,
  fire: IconFire,
  flag: IconFlag,
};