import type { ButtonHTMLAttributes } from 'react';
import { ShortcutBadge } from '../Graphics';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  wide?: boolean;
  align?: 'left' | 'center';
  showShortcut?: boolean;
}

export function Button({
  variant = 'primary',
  wide = true,
  align = 'center',
  showShortcut,
  className = '',
  children,
  ...rest
}: ButtonProps) {
  const classes = ['button', `button--${variant}`, `button--align-${align}`];
  if (wide) classes.push('button--wide');
  if (className) classes.push(className);

  return (
    <button className={classes.join(' ')} {...rest}>
      {children}
      {showShortcut && <ShortcutBadge className="button__shortcut" />}
    </button>
  );
}