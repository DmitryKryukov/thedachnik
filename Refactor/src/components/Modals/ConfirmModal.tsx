import { useEffect, useRef } from 'react';
import { Button, type ButtonVariant } from '../Button/Button';
import { useTranslation } from '../../i18n/LangContext';
import { useIsDesktop } from '../../hooks/useIsDesktop';

interface ConfirmModalProps {
  open: boolean;
  title: string;
  text?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  // Стиль подтверждающей кнопки — под действие: destructive (danger) или
  // акцентный (primary). По умолчанию danger.
  confirmVariant?: ButtonVariant;
  onConfirm: () => void;
  onCancel: () => void;
}

// Компактный подтверждающий диалог в середине экрана — поверх открытой
// модалки (z-index 4). Универсальный: подходит под любое действие — удаление,
// архивация и т.д. Закрытие: «Отменить», клик по оверлею или Escape. Escape
// ловится в capture-фазе с stopPropagation, чтобы не сработал Escape открытой
// под ним модалки.
export function ConfirmModal({
  open,
  title,
  text,
  confirmLabel,
  cancelLabel,
  confirmVariant = 'danger',
  onConfirm,
  onCancel,
}: ConfirmModalProps) {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const isDesktop = useIsDesktop();

  useEffect(() => {
    if (wrapperRef.current) {
      wrapperRef.current.inert = !open;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopPropagation();
        onCancel();
      }
    };
    document.addEventListener('keydown', handleKeyDown, true);
    return () => document.removeEventListener('keydown', handleKeyDown, true);
  }, [open, onCancel]);

  useEffect(() => {
    if (!open || !isDesktop) return;
    const focusTimer = requestAnimationFrame(() => {
      cancelRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(focusTimer);
  }, [open, isDesktop, onCancel]);

  return (
    <div
      ref={wrapperRef}
      className={`confirm-modal${open ? ' confirm-modal--open' : ''}`}
      role="alertdialog"
      aria-modal="true"
      aria-label={title}
      aria-hidden={!open}
    >
      <div className="confirm-modal__overlay" onClick={onCancel} />
      <div className="confirm-modal__dialog">
        <div className="confirm-modal__body">
          <h2 className="confirm-modal__title">{title}</h2>
          {text && <p className="confirm-modal__text">{text}</p>}
        </div>
        <footer className="confirm-modal__footer">
          <Button ref={cancelRef} type="button" variant="secondary" onClick={onCancel}>
            {cancelLabel ?? t('common.cancel')}
          </Button>
          <Button type="button" variant={confirmVariant} onClick={onConfirm}>
            {confirmLabel ?? t('common.delete')}
          </Button>
        </footer>
      </div>
    </div>
  );
}
