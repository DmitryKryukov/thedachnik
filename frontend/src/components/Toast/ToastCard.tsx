import type { CSSProperties } from 'react';
import { TOAST_ICONS, ToastClose } from './ToastIcons';
import type { ToastKind } from './ToastContext';

interface ToastCardProps {
  kind: ToastKind;
  message: string;
  /** Вторая строка (подробность) — как у ошибок «Не удалось импортировать доску». */
  detail?: string;
  count?: number;
  /** Стартовый угол поворота (градусы) для анимации появления. */
  rotate?: number;
  leaving?: boolean;
  /** Крестик закрытия. Статичный тост (без onClose) крестик не рисует. */
  onClose?: () => void;
  /** Клик по телу тоста (живой тост закрывается кликом). */
  onDismiss?: () => void;
  /** Справочный тост: без анимации появления и без поворота. */
  isStatic?: boolean;
}

/** Презентационная карточка тоста — один визуал для живых тостов и справочника. */
export function ToastCard({
  kind,
  message,
  detail,
  count,
  rotate = 0,
  leaving = false,
  onClose,
  onDismiss,
  isStatic = false,
}: ToastCardProps) {
  const Icon = TOAST_ICONS[kind];
  const classes = ['toast', `toast--${kind}`, leaving ? 'toast--leaving' : '', isStatic ? 'toast--static' : '']
    .filter(Boolean)
    .join(' ');
  return (
    <div
      className={classes}
      style={
        isStatic
          ? undefined
          : { '--toast-burst': `${rotate}deg` } as CSSProperties
      }
      role="status"
      onClick={onDismiss}
    >
      <span className="toast__icon" aria-hidden="true">
        <Icon />
      </span>
      <span className="toast__content">
        <span className="toast__label">{message}</span>
        {detail !== undefined && <span className="toast__detail">{detail}</span>}
      </span>
      {count !== undefined && (
        <span className="toast__count" aria-hidden="true">
          {count}
        </span>
      )}
      {onClose && (
        <button
          type="button"
          className="toast__close"
          aria-label="Закрыть"
          onClick={(event) => {
            event.stopPropagation();
            onClose();
          }}
        >
          <ToastClose />
        </button>
      )}
    </div>
  );
}