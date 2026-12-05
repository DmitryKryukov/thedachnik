import type { Ref } from 'react';
import { SearchBar } from './SearchBar';
import { StatusFilter } from './StatusFilter';
import { CutSelect } from './CutSelect';
import { UserMenu } from './UserMenu';
import { NotificationButton } from './NotificationButton';
import { BoardSelect } from './BoardSelect';
import { SelectionSelect } from './SelectionSelect';
import { TaskStatus, TaskCut } from '../../types/task';
import type { AvatarEmotion } from '../../types/uiColor';
import { Logo } from '../Graphics';
import { SegmentedControl, type SegmentActivation } from '../SegmentedControl/SegmentedControl';
import type { BoardApi } from '../../screens/TaskManager/model/useBoard';
import type { SelectionTab } from '../../utils/boardViewStorage';
import { useTranslation } from '../../i18n/LangContext';

interface HeaderProps {
  board: BoardApi;
  selectionTab: SelectionTab;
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
  onSelectionTabChange: (tab: SelectionTab) => void;
  onCreateBoard: () => void;
  onEditBoard: (id: string) => void;
  onCreateSelection: () => void;
  onEditSelection: (id: string) => void;
  onOpenSettings: () => void;
  onOpenSubscription: () => void;
  onOpenHotkeys: () => void;
  onOpenHelp: () => void;
  onLogout: () => void;
  onImportBoard: (file: File) => void;
  onExportBoard: () => void;
  searchInputRef?: Ref<HTMLInputElement>;
}

// Шапка (эталон ноябрьской сборки): слева логотип, центр — поиск и разрезы,
// справа — меню досок, уведомления и аккаунт; под строкой — контрол выборок
// со вкладками «План»/«Задачи».
export function Header({
  board,
  selectionTab,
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
  onSelectionTabChange,
  onCreateBoard,
  onEditBoard,
  onCreateSelection,
  onEditSelection,
  onOpenSettings,
  onOpenSubscription,
  onOpenHotkeys,
  onOpenHelp,
  onLogout,
  onImportBoard,
  onExportBoard,
  searchInputRef,
}: HeaderProps) {
  const { t } = useTranslation();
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
        <BoardSelect
          boards={board.boards}
          activeBoardId={board.activeBoardId}
          onSwitchBoard={board.switchBoard}
          onEditBoard={onEditBoard}
          onCreateBoard={onCreateBoard}
        />
        <NotificationButton />
        <UserMenu userName={userName} avatarEmotion={avatarEmotion} onOpenSettings={onOpenSettings} onOpenSubscription={onOpenSubscription} onOpenHotkeys={onOpenHotkeys} onOpenHelp={onOpenHelp} onLogout={onLogout} onImportBoard={onImportBoard} onExportBoard={onExportBoard} />
      </div>
      <div className="main-header__cut-row">
        <SelectionSelect
          selections={board.selections}
          selectionId={board.activeSelectionId}
          onSwitchWholeBoard={() => board.setActiveSelectionId('')}
          onSelect={board.setActiveSelectionId}
          onEdit={onEditSelection}
          onCreate={onCreateSelection}
        />
        {board.activeSelectionId && (
          <SegmentedControl
            value={selectionTab}
            options={[
              { value: 'scope', label: t('selection.tabScope') },
              { value: 'tasks', label: t('selection.tabTasks') },
            ]}
            onChange={(value) => onSelectionTabChange(value as SelectionTab)}
            label={t('selection.tabsLabel')}
            className="main-header__selection-tabs"
          />
        )}
      </div>
    </header>
  );
}
