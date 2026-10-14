import { useState } from 'react';
import { IconNotification, IconNotificationSlip } from '../Icons';
import { IllustrationNotificationZeroState } from '../Illustration';
import { usePopover } from '../../hooks/usePopover';
import { loadDoNotDisturb, saveDoNotDisturb } from '../../utils/notificationStorage';

export function NotificationButton() {
  const {
    isOpen,
    close,
    handleMouseEnter,
    handleMouseLeave,
    handleClick,
    rootRef,
  } = usePopover({ hoverDelayMs: 500, leaveDelayMs: 150 });

  const [doNotDisturb, setDoNotDisturb] = useState(loadDoNotDisturb);
  const [isShaking, setIsShaking] = useState(false);

  const toggleDoNotDisturb = () => {
    const next = !doNotDisturb;
    setDoNotDisturb(next);
    saveDoNotDisturb(next);
    if (!next) setIsShaking(true);
  };

  return (
    <div
      className="user-menu"
      ref={rootRef}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
    >
      <button
        type="button"
        className={`main-header__icon-btn${isShaking ? ' main-header__icon-btn--shake' : ''}`}
        aria-label="Уведомления"
        aria-haspopup="true"
        aria-expanded={isOpen}
        onClick={handleClick}
        onAnimationEnd={() => setIsShaking(false)}
      >
        {doNotDisturb ? <IconNotificationSlip className="origin-top-center" /> : <IconNotification className="origin-top-center" />}
      </button>

      {isOpen && (
        <>
          <div className="user-menu__bridge" aria-hidden="true" />
          <div
            className="user-menu__popover user-menu__popover--notifications"
            role="dialog"
            aria-label="Уведомления"
          >
            <div className="notification-zero">
              <p className="notification-zero__title">Уведомления</p>
              <div className="notification-zero__row">
                <IllustrationNotificationZeroState className="notification-zero__illustration" />
                <p className="notification-zero__hint">Нет непрочитанных</p>
              </div>
            </div>

            <div className="user-menu__divider" aria-hidden="true" />

            <div className="notification-row notification-row--static">
              <span className="notification-row__label">Не беспокоить</span>
              <button
                type="button"
                role="switch"
                aria-checked={doNotDisturb}
                aria-label="Не беспокоить"
                className={`switch${doNotDisturb ? ' switch--on' : ''}`}
                onClick={toggleDoNotDisturb}
              >
                <span className="switch__thumb" />
              </button>
            </div>

            <div className="user-menu__divider user-menu__divider--invisible" aria-hidden="true" />

            <button type="button" className="notification-row" onClick={close}>
              <span className="notification-row__label">Настройки уведомлений</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}