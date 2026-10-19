import { useRef, useState } from 'react';
import { IconNotification, IconNotificationSlip } from '../Icons';
import { IllustrationNotificationZeroState } from '../Illustration';
import { usePopover } from '../../hooks/usePopover';
import { useSmartAnchor } from '../../hooks/useSmartAnchor';
import { loadDoNotDisturb, saveDoNotDisturb } from '../../utils/notificationStorage';
import { useTranslation } from '../../i18n/LangContext';

export function NotificationButton() {
  const { t } = useTranslation();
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
        ref={triggerRef}
        type="button"
        className={`main-header__icon-btn${isShaking ? ' main-header__icon-btn--shake' : ''}`}
        aria-label={t('header.notificationsAria')}
        aria-haspopup="true"
        aria-expanded={isOpen}
        onClick={handleClick}
        onAnimationEnd={() => setIsShaking(false)}
      >
        {doNotDisturb ? <IconNotificationSlip className="origin-top-center icon-24" /> : <IconNotification className="origin-top-center icon-24" />}
      </button>

      {isOpen && (
        <>
          <div className="user-menu__bridge" aria-hidden="true" />
          <div
            ref={popoverRef}
            className="user-menu__popover user-menu__popover--notifications"
            role="dialog"
            aria-label={t('header.notificationsAria')}
            style={
              popoverStyle
                ? { left: popoverStyle.left, top: popoverStyle.top }
                : undefined
            }
          >
            <div className="notification-zero">
              <p className="notification-zero__title">{t('notifications.title')}</p>
              <div className="notification-zero__row">
                <IllustrationNotificationZeroState className="notification-zero__illustration" />
                <p className="notification-zero__hint">{t('notifications.hint')}</p>
              </div>
            </div>

            <div className="user-menu__divider" aria-hidden="true" />

            <div className="notification-row notification-row--static">
              <span className="notification-row__label">{t('notifications.doNotDisturb')}</span>
              <button
                type="button"
                role="switch"
                aria-checked={doNotDisturb}
                aria-label={t('notifications.doNotDisturbAria')}
                className={`switch${doNotDisturb ? ' switch--on' : ''}`}
                onClick={toggleDoNotDisturb}
              >
                <span className="switch__thumb" />
              </button>
            </div>

            <div className="user-menu__divider user-menu__divider--invisible" aria-hidden="true" />

            <button type="button" className="notification-row" onClick={close}>
              <span className="notification-row__label">{t('notifications.settings')}</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}