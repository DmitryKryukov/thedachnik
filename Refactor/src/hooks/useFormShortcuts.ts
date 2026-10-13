import type { KeyboardEvent } from 'react';

export function useFormShortcuts(onSubmit: () => void) {
  return (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && event.key === 'Enter') {
      event.preventDefault();
      onSubmit();
    }
  };
}
