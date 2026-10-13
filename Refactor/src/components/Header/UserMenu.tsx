import { useState } from 'react';
import { Avatar } from '../Graphics';
import { IconLogOut, IconSettings } from '../Icons';

interface UserMenuProps {
  userName: string;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function UserMenu({ userName, onOpenSettings, onLogout }: UserMenuProps) {
  const [isOpen, setIsOpen] = useState(false);

  const close = () => setIsOpen(false);

  return (
    <div
      className="user-menu"
      onMouseEnter={() => setIsOpen(true)}
      onMouseLeave={() => setIsOpen(false)}
    >
      <div className="user-menu__trigger">
        <Avatar className="user-menu__avatar" />
        <span className="user-menu__name">{userName}</span>
      </div>

      {isOpen && (
        <>
          <div className="user-menu__bridge" aria-hidden="true" />
          <div className="user-menu__popover" role="menu">
          <button
            type="button"
            className="user-menu__item"
            onClick={() => {
              close();
              onOpenSettings();
            }}
          >
            <IconSettings />
            Настройка
          </button>
          <button
            type="button"
            className="user-menu__item user-menu__item--danger"
            onClick={() => {
              close();
              onLogout();
            }}
          >
            <IconLogOut />
            Выйти
          </button>
          </div>
        </>
      )}
    </div>
  );
}