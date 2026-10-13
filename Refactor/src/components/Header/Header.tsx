import { SearchBar } from './SearchBar';
import { StatusFilter } from './StatusFilter';
import { UserMenu } from './UserMenu';
import { TaskStatus } from '../../types/task';
import { Logo } from '../Graphics';

interface HeaderProps {
  searchValue: string;
  status: TaskStatus | '';
  userName: string;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: TaskStatus | '') => void;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function Header({
  searchValue,
  status,
  userName,
  onSearchChange,
  onStatusChange,
  onOpenSettings,
  onLogout,
}: HeaderProps) {
  return (
    <header className="main-header">
      <Logo className="main-header__logotype" />
      <div className="main-header__filter-wrapper">
        <SearchBar value={searchValue} onChange={onSearchChange} />
        <StatusFilter value={status} onChange={onStatusChange} />
      </div>
      <div className="main-header__user-wrapper">
        <UserMenu
          userName={userName}
          onOpenSettings={onOpenSettings}
          onLogout={onLogout}
        />
      </div>
    </header>
  );
}