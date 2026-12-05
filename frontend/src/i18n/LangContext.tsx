import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { en } from './en';
import { ru, type TranslationKey } from './ru';
import { LANGS, type Lang } from './types';
import { loadLang, saveLang } from '../utils/langStorage';

const dictionaries: Record<Lang, Record<TranslationKey, string>> = { ru, en };

export interface TranslationParams {
  [name: string]: string | number;
}

interface LangContextValue {
  lang: Lang;
  setLang: (lang: Lang) => void;
  t: (key: TranslationKey, params?: TranslationParams) => string;
}

const LangContext = createContext<LangContextValue | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => loadLang());

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    saveLang(next);
  }, []);

  // t(key, params): значения словаря с плейсхолдерами {{name}} подставляют
  // параметры из объекта params.
  const t = useCallback(
    (key: TranslationKey, params?: TranslationParams): string => {
      let value: string = dictionaries[lang][key];
      if (params) {
        for (const [name, param] of Object.entries(params)) {
          value = value.split(`{{${name}}}`).join(String(param));
        }
      }
      return value;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);

  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useTranslation() {
  const value = useContext(LangContext);
  if (!value) {
    throw new Error('useTranslation должен вызываться внутри <LangProvider>');
  }
  return value;
}

export { LANGS };
export type { Lang, TranslationKey };
