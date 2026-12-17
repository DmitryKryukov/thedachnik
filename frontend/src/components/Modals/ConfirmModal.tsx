import { useRef, type ReactNode, type RefObject } from 'react';
import { Button, type ButtonVariant } from '../Button/Button';
import { useTranslation } from '../../i18n/LangContext';
import { useModalFocus } from '../../hooks/useModalFocus';
import { IconCross } from '../Icons';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  text?: string;
  children?: ReactNode;
  background?: ReactNode;
  firstFieldRef?: RefObject<HTMLElement>;
  confirmDisabled?: boolean;
  confirmLabel?: ReactNode;
  confirmRef?: RefObject<HTMLButtonElement>;
  // Стиль подтверждающей кнопки — под действие: destructive (danger) или
  // акцентный (primary). По умолчанию danger.
  confirmVariant?: ButtonVariant;
  onConfirm: () => void;
  onCancel: () => void;
}

// Компактный подтверждающий диалог в середине экрана — поверх открытой
// модалки (z-index 4). Универсальный: подходит под любое действие — удаление,
// архивация и т.д. Закрытие: крестик, клик по оверлею или Escape. Escape
// обрабатывается общим стеком слоёв только для верхнего диалога.
export function ConfirmModal({
  open,
  title,
  text,
  children,
  background,
  firstFieldRef,
  confirmDisabled,
  confirmLabel,
  confirmRef,
  confirmVariant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalFocus({ open, wrapperRef, firstFieldRef: firstFieldRef ?? closeRef, onEscape: onCancel });

  return (
    <div
      ref={wrapperRef}
      tabIndex={-1}
      data-modal-layer
      className={`confirm-modal${open ? ' confirm-modal--open' : ''}`}
      role={children ? 'dialog' : 'alertdialog'}
      aria-modal="true"
      aria-label={title}
      aria-hidden={!open}
    >
      <div className="confirm-modal__overlay" onClick={onCancel} />
      <div className="confirm-modal__dialog">
        {background}
        <div className="confirm-modal__body">
          <div className="confirm-modal__header">
            <h2 className="confirm-modal__title">{title}</h2>
            <button ref={closeRef} type="button" className="confirm-modal__close" aria-label={t('common.close')} onClick={onCancel}>
              <IconCross className="icon-24" />
            </button>
          </div>
          {text && <p className="confirm-modal__text">{text}</p>}
          {children}
        </div>
        <footer className="confirm-modal__footer">
          <Button ref={confirmRef} type="button" variant={confirmVariant} disabled={confirmDisabled} onClick={onConfirm}>
            {confirmLabel ?? t('common.delete')}
          </Button>
        </footer>
      </div>
    </div>
  );
}
