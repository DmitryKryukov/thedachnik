import type { ReactNode } from 'react';
import { Fragment } from 'react';
import { IconCommand, IconEnter, IconOption } from '../Icons';

/** Клавиша хоткея: либо текст (label внутри кейкапа), либо иконка-штрих. */
export type ShortcutKey =
  | 'command'
  | 'option'
  | 'enter'
  | 'shift'
  | 'enterArrow'
  | (string & {});

interface ShortcutBadgeProps {
  keys: ShortcutKey[];
  className?: string;
}

const ICON_KEYS: Record<string, ReactNode> = {
  command: <IconCommand />,
  option: <IconOption />,
  enter: <IconEnter />,
  enterArrow: <IconEnter />,
};

// Отступы отдельных клавиш по макету: у «shift» — 20px справа, у «enter» — 20px
// слева, чтобы вставки не выглядели квадратными кейкапами без воздуха.
const KEY_PADDING_MODIFIER: Record<string, string> = {
  shift: ' shortcut-badge__key--shift',
  enter: ' shortcut-badge__key--enter',
  enterArrow: ' shortcut-badge__key--enter',
};

export function ShortcutBadge({ keys, className }: ShortcutBadgeProps) {
  if (!keys.length) return null;
  return (
    <span className={`shortcut-badge${className ? ` ${className}` : ''}`}>
      {keys.map((key, index) => {
        const icon = ICON_KEYS[key];
        return (
          <Fragment key={index}>
            {index > 0 && <span className="shortcut-badge__sep">+</span>}
            {icon ? (
              <span className={`shortcut-badge__key shortcut-badge__key--icon${KEY_PADDING_MODIFIER[key] ?? ''}`}>{icon}</span>
            ) : (
              <span className={`shortcut-badge__key${KEY_PADDING_MODIFIER[key] ?? ''}`}>{key}</span>
            )}
          </Fragment>
        );
      })}
    </span>
  );
}