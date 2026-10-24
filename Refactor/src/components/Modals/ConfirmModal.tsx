import { useRef } from 'react';
import { Button, type ButtonVariant } from '../Button/Button';
import { useTranslation } from '../../i18n/LangContext';
import { useModalFocus } from '../../hooks/useModalFocus';
import { IconCross } from '../Icons';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  text?: string;
  confirmLabel?: string;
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
  confirmLabel,
  confirmVariant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  useModalFocus({ open, wrapperRef, firstFieldRef: closeRef, onEscape: onCancel });

  return (
    <div
      ref={wrapperRef}
      tabIndex={-1}
      data-modal-layer
      className={`confirm-modal${open ? ' confirm-modal--open' : ''}`}
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      aria-hidden={!open}
    >
      <div className="confirm-modal__overlay" onClick={onCancel} />
      <div className="confirm-modal__dialog">
        <div className="confirm-modal__body">
          <div className="confirm-modal__header">
            <h2 className="confirm-modal__title">{title}</h2>
            <button ref={closeRef} type="button" className="confirm-modal__close" aria-label={t('common.close')} onClick={onCancel}>
              <IconCross className="icon-24" />
            </button>
          </div>
          {text && <p className="confirm-modal__text">{text}</p>}
        </div>
        <footer className="confirm-modal__footer">
          <Button type="button" variant={confirmVariant} onClick={onConfirm}>
            {confirmLabel ?? t('common.delete')}
          </Button>
        </footer>
      </div>
    </div>
  );
}
