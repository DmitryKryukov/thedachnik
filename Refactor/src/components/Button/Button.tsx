import type { ButtonHTMLAttributes } from 'react';
import { ShortcutBadge } from '../Graphics';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  align?: 'left' | 'center';
  showShortcut?: boolean;
}

export function Button({
  align = 'center',
  showShortcut,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const classes = [
    'button',
    'button--primary',
    'button--wide',
    `button--align-${align}`,
  ];
  if (className) classes.push(className);

  return (
    <button className={classes.join(' ')} {...rest}>
      {children}
      {showShortcut && <ShortcutBadge className="button__shortcut" />}
    </button>
  );
}