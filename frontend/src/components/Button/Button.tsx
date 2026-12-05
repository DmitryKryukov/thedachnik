import {
  forwardRef,
  type ButtonHTMLAttributes,
} from 'react';
import { ShortcutBadge, type ShortcutKey } from '../Graphics';
import { useHotkeys } from '../../hooks/useHotkeys';

export type ButtonVariant = 'primary' | 'danger' | 'secondary';

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: ButtonVariant;
  align?: 'left' | 'center';
  showShortcut?: boolean;
  shortcut?: ShortcutKey[];
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  {
    variant = 'primary',
    align = 'center',
    showShortcut,
    shortcut = ['shift', 's'],
    className = '',
    children,
    ...rest
  },
  ref,
) {
  const { hotkeysEnabled } = useHotkeys();
  const classes = [
    'button',
    `button--${variant}`,
    'button--wide',
    `button--align-${align}`,
  ];
  if (className) classes.push(className);

  return (
    <button ref={ref} className={classes.join(' ')} {...rest}>
      {children}
      {showShortcut && hotkeysEnabled && (
        <ShortcutBadge keys={shortcut} className="button__shortcut" />
      )}
    </button>
  );
});
