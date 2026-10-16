import type { KeyboardEvent } from 'react';

export function useFormShortcuts(onSubmit: () => void) {
  return (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.shiftKey && event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
      return;
    }
    if (event.key !== 'Enter') return;
    const target = event.target as HTMLElement;
    if (target.tagName === 'TEXTAREA') return;
    if (target.isContentEditable) return;
    event.preventDefault();
  };
}
