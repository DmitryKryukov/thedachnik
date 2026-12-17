import { useRef } from 'react';
import { Avatar } from '../Graphics';
import { IconArrowUpRight, IconLogOut, IconShareIos } from '../Icons';
import { usePopover } from '../../hooks/usePopover';
import { useSmartAnchor } from '../../hooks/useSmartAnchor';
import { useTranslation } from '../../i18n/LangContext';
import type { AvatarEmotion } from '../../types/uiColor';

interface UserMenuProps {
  userName: string;
  avatarEmotion: AvatarEmotion;
  onPrepareSettings: () => void;
  onOpenSettings: () => void;
  onOpenSubscription: () => void;
  onOpenHotkeys: () => void;
  onOpenHelp: () => void;
  onLogout: () => void;
  onImportBoard: (file: File) => void;
  onExportBoard: () => void;
}

export function UserMenu({
  userName,
  avatarEmotion,
  onPrepareSettings,
  onOpenSettings,
  onOpenSubscription,
  onOpenHotkeys,
  onOpenHelp,
  onLogout,
  onImportBoard,
  onExportBoard,
}: UserMenuProps) {
  const { t } = useTranslation();
  const {
    isOpen,
    close,
    handleMouseEnter,
    handleMouseLeave,
    handleClick,
    rootRef,
  } = usePopover({ hoverDelayMs: 500, leaveDelayMs: 150 });

  const email = `${userName}@email.ru`.toLowerCase();
  const importInputRef = useRef<HTMLInputElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);

  const { targetRef: popoverRef, style: popoverStyle } = useSmartAnchor({
    anchor: isOpen
      ? triggerRef.current?.getBoundingClientRect() ?? {
          top: 0,
          left: 0,
          bottom: 0,
          right: 0,
        }
      : { top: 0, left: 0, bottom: 0, right: 0 },
    placement: { side: 'bottom', align: 'end' },
    offset: 6,
  });

  const handleImportClick = () => {
    close();
    importInputRef.current?.click();
  };

  const handleImportFileChange = (
    event: React.ChangeEvent<HTMLInputElement>,
  ) => {
    const file = event.target.files?.[0];
    if (file) {
      onImportBoard(file);
    }
    event.target.value = '';
  };

  return (
    <div
      className="user-menu"
      ref={rootRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        ref={triggerRef}
        type="button"
        className="main-header__icon-btn main-header__icon-btn--avatar"
        aria-label={t('header.userMenuAria')}
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onPointerEnter={onPrepareSettings}
        onFocus={onPrepareSettings}
        onClick={handleClick}
      >
        <Avatar emotion={avatarEmotion} className="main-header__avatar" />
      </button>

      <input
        ref={importInputRef}
        type="file"
        accept="application/json,.json"
        className="user-menu__file-input"
        onChange={handleImportFileChange}
      />

      {isOpen && (
        <>
          <div className="user-menu__bridge" aria-hidden="true" />
          <div
            ref={popoverRef}
            className="user-menu__popover"
            role="menu"
            style={
              popoverStyle
                ? { left: popoverStyle.left, top: popoverStyle.top }
                : undefined
            }
          >
            <div className="user-menu__account">
              <Avatar emotion={avatarEmotion} className="user-menu__avatar" />
              <div className="user-menu__account-text">
                <span className="user-menu__account-name">{userName}</span>
                <span className="user-menu__account-email">{email}</span>
              </div>
            </div>

            <button
              type="button"
              className="user-menu__item"
              onClick={() => {
                close();
                onOpenSubscription();
              }}
            >
              <span className="user-menu__item-label">{t('userMenu.account')}</span>
              <IconArrowUpRight className="user-menu__item-icon icon-16" />
            </button>

            <div className="user-menu__divider user-menu__divider--invisible" aria-hidden="true" />

            <button
              type="button"
              className="user-menu__item"
              onClick={() => {
                close();
                onOpenSettings();
              }}
            >
              <span className="user-menu__item-label">{t('userMenu.settings')}</span>
            </button>

            <div className="user-menu__divider" aria-hidden="true" />

            <button type="button" className="user-menu__item" onClick={handleImportClick}>
              <span className="user-menu__item-label">{t('userMenu.import')}</span>
            </button>

            <div className="user-menu__divider user-menu__divider--invisible" aria-hidden="true" />

            <button
              type="button"
              className="user-menu__item"
              onClick={onExportBoard}
            >
              <span className="user-menu__item-label">{t('userMenu.export')}</span>
              <IconShareIos className="user-menu__item-icon icon-16" />
            </button>

            <div className="user-menu__divider" aria-hidden="true" />

            <button
              type="button"
              className="user-menu__item"
              onClick={() => {
                // Меню размонтируется: возвращать фокус нужно на его триггер.
                triggerRef.current?.focus({ preventScroll: true });
                close();
                onOpenHelp();
              }}
            >
              <span className="user-menu__item-label">{t('userMenu.help')}</span>
            </button>

            <div className="user-menu__divider user-menu__divider--invisible" aria-hidden="true" />

            <button
              type="button"
              className="user-menu__item"
              onClick={() => {
                close();
                onOpenHotkeys();
              }}
            >
              <span className="user-menu__item-label">{t('userMenu.hotkeys')}</span>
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
              <span className="user-menu__item-label">{t('userMenu.logout')}</span>
              <IconLogOut className="user-menu__item-icon icon-16" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
