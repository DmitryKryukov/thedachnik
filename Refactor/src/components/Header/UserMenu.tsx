import { Avatar } from '../Graphics';
import { IconArrowUpRight, IconLogOut } from '../Icons';
import { usePopover } from '../../hooks/usePopover';

interface UserMenuProps {
  userName: string;
  onOpenSettings: () => void;
  onLogout: () => void;
}

export function UserMenu({ userName, onOpenSettings, onLogout }: UserMenuProps) {
  const {
    isOpen,
    close,
    handleMouseEnter,
    handleMouseLeave,
    handleClick,
    rootRef,
  } = usePopover({ hoverDelayMs: 500, leaveDelayMs: 150 });

  const email = `${userName}@rwb.ru`.toLowerCase();

  return (
    <div
      className="user-menu"
      ref={rootRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        type="button"
        className="main-header__icon-btn main-header__icon-btn--avatar"
        aria-label="Меню пользователя"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onClick={handleClick}
      >
        <Avatar className="main-header__avatar" />
      </button>

      {isOpen && (
        <>
          <div className="user-menu__bridge" aria-hidden="true" />
          <div className="user-menu__popover" role="menu">
            <div className="user-menu__account">
              <Avatar className="user-menu__avatar" />
              <div className="user-menu__account-text">
                <span className="user-menu__account-name">{userName}</span>
                <span className="user-menu__account-email">{email}</span>
              </div>
            </div>

            <button
              type="button"
              className="user-menu__item"
              onClick={close}
            >
              <span className="user-menu__item-label">Управление аккаунтом</span>
              <IconArrowUpRight className="user-menu__item-icon" />
            </button>

            <button
              type="button"
              className="user-menu__item"
              onClick={() => {
                close();
                onOpenSettings();
              }}
            >
              <span className="user-menu__item-label">Настройки</span>
            </button>

            <div className="user-menu__divider" aria-hidden="true" />

            <button type="button" className="user-menu__item" onClick={close}>
              <span className="user-menu__item-label">Помощь</span>
            </button>

            <button type="button" className="user-menu__item" onClick={close}>
              <span className="user-menu__item-label">Горячие клавиши</span>
            </button>

            <div className="user-menu__divider" aria-hidden="true" />

            <button
              type="button"
              className="user-menu__item user-menu__item--danger"
              onClick={() => {
                close();
                onLogout();
              }}
            >
              <span className="user-menu__item-label">Выйти</span>
              <IconLogOut className="user-menu__item-icon" width={16} height={16} />
            </button>
          </div>
        </>
      )}
    </div>
  );
}