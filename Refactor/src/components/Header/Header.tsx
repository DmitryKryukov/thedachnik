import type { Ref } from 'react';
import { SearchBar } from './SearchBar';
import { StatusFilter } from './StatusFilter';
import { UserMenu } from './UserMenu';
import { NotificationButton } from './NotificationButton';
import { TaskStatus } from '../../types/task';
import { Logo } from '../Graphics';

interface HeaderProps {
  userName: string;
  searchValue: string;
  status: TaskStatus | '';
  onSearchChange: (value: string) => void;
  onStatusChange: (value: TaskStatus | '') => void;
  onOpenSettings: () => void;
  onOpenSubscription: () => void;
  onOpenHotkeys: () => void;
  onLogout: () => void;
  onImportBoard: (file: File) => void;
  onExportBoard: () => void;
  searchInputRef?: Ref<HTMLInputElement>;
}

export function Header({
  userName,
  searchValue,
  status,
  onSearchChange,
  onStatusChange,
  onOpenSettings,
  onOpenSubscription,
  onOpenHotkeys,
  onLogout,
  onImportBoard,
  onExportBoard,
  searchInputRef,
}: HeaderProps) {
  return (
    <header className="main-header">
      <Logo className="main-header__logotype" />
      <div className="main-header__filter-wrapper">
        <SearchBar
          value={searchValue}
          onChange={onSearchChange}
          inputRef={searchInputRef}
        />
        <StatusFilter value={status} onChange={onStatusChange} />
      </div>
      <div className="main-header__aside">
        <NotificationButton />
        <UserMenu userName={userName} onOpenSettings={onOpenSettings} onOpenSubscription={onOpenSubscription} onOpenHotkeys={onOpenHotkeys} onLogout={onLogout} onImportBoard={onImportBoard} onExportBoard={onExportBoard} />
      </div>
    </header>
  );
}