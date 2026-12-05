import { createContext } from 'react';
/** Portal UI belongs to its own editor, including when several editors are mounted. */
export const EditorUIContext = createContext({ onLinkOpen: (_open: boolean) => {} });
