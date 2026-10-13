import { IconCross, IconSearch } from '../Icons';

interface SearchBarProps {
  value: string;
  onChange: (value: string) => void;
}

export function SearchBar({ value, onChange }: SearchBarProps) {
  return (
    <div className="main-header__search-wrapper field-fade">
      <input
        type="search"
        className="main-header__search input"
        placeholder="Найти задачи"
        autoComplete="off"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      />
      <IconSearch className="icon--search" />
      {value && (
        <button
          type="button"
          className="main-header__search-clear"
          aria-label="Очистить поиск"
          onClick={() => onChange('')}
        >
          <IconCross />
        </button>
      )}
    </div>
  );
}