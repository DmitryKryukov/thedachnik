import type { Ref } from 'react';
import { SearchBar } from './SearchBar';
import { StatusFilter } from './StatusFilter';
import { CutSelect } from './CutSelect';
import { UserMenu } from './UserMenu';
import { NotificationButton } from './NotificationButton';
import { TaskStatus, TaskCut } from '../../types/task';
import type { AvatarEmotion } from '../../types/uiColor';
import { Logo } from '../Graphics';
import type { SegmentActivation } from '../SegmentedControl/SegmentedControl';

interface HeaderProps {
  userName: string;
  avatarEmotion: AvatarEmotion;
  searchValue: string;
  status: TaskStatus | '';
  cut: TaskCut;
  /** Свитч «Скрыть выполненные»: фильтрует задачи с галочкой во всех разрезах. */
  hideCompleted: boolean;
  /** Пустая доска (нет треков): панелька разрезов прозрачна и некликабельна. */
  cutPanelEmpty?: boolean;
  onSearchChange: (value: string) => void;
  onStatusChange: (value: TaskStatus | '') => void;
  onCutChange: (value: TaskCut, activation?: SegmentActivation) => void;
  onHideCompletedChange: (next: boolean) => void;
  onOpenSettings: () => void;
  onOpenSubscription: () => void;
  onOpenHotkeys: () => void;
  onOpenHelp: () => void;
  onLogout: () => void;
  onImportBoard: (file: File) => void;
  onExportBoard: () => void;
  searchInputRef?: Ref<HTMLInputElement>;
}

export function Header({
  userName,
  avatarEmotion,
  searchValue,
  status,
  cut,
  hideCompleted,
  cutPanelEmpty,
  onSearchChange,
  onStatusChange,
  onCutChange,
  onHideCompletedChange,
  onOpenSettings,
  onOpenSubscription,
  onOpenHotkeys,
  onOpenHelp,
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
        <CutSelect
          value={cut}
          onChange={onCutChange}
          hideCompleted={hideCompleted}
          onHideCompletedChange={onHideCompletedChange}
          empty={cutPanelEmpty}
        />
        <StatusFilter value={status} onChange={onStatusChange} />
      </div>
      <div className="main-header__aside">
        <NotificationButton />
        <UserMenu userName={userName} avatarEmotion={avatarEmotion} onOpenSettings={onOpenSettings} onOpenSubscription={onOpenSubscription} onOpenHotkeys={onOpenHotkeys} onOpenHelp={onOpenHelp} onLogout={onLogout} onImportBoard={onImportBoard} onExportBoard={onExportBoard} />
      </div>
    </header>
  );
}
