import type { Ref } from 'react';
import { IconCross, IconSearch } from '../Icons';
import { useTranslation } from '../../i18n/LangContext';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
  inputRef?: Ref<HTMLInputElement>;
}

export function SearchBar({ value, onChange, inputRef }: SearchBarProps) {
  const { t } = useTranslation();
  return (
    <div className="main-header__search-wrapper field-fade">
      <input
        ref={inputRef}
        type="search"
        className="main-header__search"
        placeholder={t('header.searchPlaceholder')}
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <IconSearch className="icon--search icon-24" />
      {value && (
        <button
          type="button"
          className="main-header__search-clear"
          aria-label={t('header.searchClear')}
          onClick={() => onChange('')}
        >
          <IconCross className="icon-20" />
        </button>
      )}
    </div>
  );
}