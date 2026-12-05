import { ReactNode, useEffect, useRef, useState, type RefObject } from 'react';
import { useModalFocus } from '../../hooks/useModalFocus';
import { ModalLayerContext } from './ModalLayerContext';
import type { ModalCloseReason } from './modalLayers';
import { useFooterFade } from '../../hooks/useFooterFade';
import { IconCross } from '../Icons';
import { useTranslation } from '../../i18n/LangContext';
import { useMotion } from '../../hooks/useMotion';

interface ModalShellProps {
  open: boolean;
  title: string;
  onClose: (reason: ModalCloseReason) => void;
  firstFieldRef?: RefObject<HTMLElement>;
  divider?: boolean;
  instantOverlay?: boolean;
  /**
   * Прямой заход по deep link: модалка появляется без анимации входа —
   * гасятся и оверлей, и слайд. Действует только на входе: закрытие всегда
   * со штатной анимацией слайда.
   */
  instant?: boolean;
  className?: string;
  children: ReactNode;
}

// Драг закрывает модалку, только если шапку утянули за 50% высоты экрана.
const DISMISS_FRACTION = 0.5;

export function ModalShell({
  open,
  title,
  onClose,
  firstFieldRef,
  divider,
  instantOverlay,
  instant,
  className,
  children,
}: ModalShellProps) {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [dragOffset, setDragOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dragPropsRef = useRef<{ startY: number } | null>(null);
  const footerFade = useFooterFade(wrapperRef, open);
  const layer = useModalFocus({ open, wrapperRef, firstFieldRef, onEscape: () => onClose('escape') });
  // В редьюс-моушн закрытие по драгу за шапку выключено: крестик/оверлей/
  // Escape остаются рабочими способами закрытия.
  const { motionEnabled } = useMotion();

  // Прямой заход по deep link: вход без анимации, закрытие — всегда штатное.
  // Мгновенность живёт, пока модалка открыта этим входом: пока `open` держит
  // конечное положение, переход гасится, а закрытие (open=false) возвращает
  // обычную анимацию слайда.
  const instantActive = !!instant && open;

  useEffect(() => {
    if (!open) {
      setDragging(false);
      setDragOffset(0);
      dragPropsRef.current = null;
    }
  }, [open]);

  const handleHeaderPointerDown = (event: React.PointerEvent<HTMLElement>) => {
    if (!motionEnabled) return;
    // Не начинаем драг с крестика/кнопок — им нужен обычный клик.
    if (event.button !== 0 || (event.target as HTMLElement).closest('button')) return;
    dragPropsRef.current = {
      startY: event.clientY,
    };
    setDragOffset(0);
    setDragging(true);
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handleHeaderPointerMove = (event: React.PointerEvent<HTMLElement>) => {
    const props = dragPropsRef.current;
    if (!props) return;
    setDragOffset(Math.max(0, event.clientY - props.startY));
  };

  const handleHeaderPointerUp = (event: React.PointerEvent<HTMLElement>) => {
    const props = dragPropsRef.current;
    if (!props) return;
    const dy = event.clientY - props.startY;
    const screenHeight = wrapperRef.current?.clientHeight ?? window.innerHeight;
    setDragging(false);
    setDragOffset(0);
    dragPropsRef.current = null;
    if (dy > screenHeight * DISMISS_FRACTION) {
      onClose('headerDrag');
    }
  };

  const handleHeaderPointerCancel = () => {
    dragPropsRef.current = null;
    setDragging(false);
    setDragOffset(0);
  };

  return (
    <div
      ref={wrapperRef}
      tabIndex={-1}
      data-modal-layer
      className={`modal-wrapper${open ? ' modal-wrapper--open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      aria-hidden={!open}
    >
      <div
        className="modal-wrapper__overlay"
        onClick={() => onClose('overlay')}
        style={
          instantOverlay
            ? { backgroundColor: 'var(--modal-overlay)', transition: 'none' }
            : instantActive
              ? { transition: 'none' }
              : undefined
        }
      />
      <div
        className={`modal${dragging ? ' modal--dragging' : ''}${footerFade.needsFade ? ' modal--footer-fade' : ''}${footerFade.isTall ? ' modal--footer-fade-tall' : ''}${className ? ` ${className}` : ''}`}
        style={dragging
          ? { translate: `0 ${dragOffset}px` }
          : instantActive
            ? { transition: 'none' }
            : undefined}
      >
        <header
          className={`modal-header${dragging ? ' modal-header--dragging' : ''}`}
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerUp}
          onPointerCancel={handleHeaderPointerCancel}
        >
          <h2 className="modal__title">{title}</h2>
          <button
            type="button"
            className="modal__close"
            aria-label={t('common.close')}
            onClick={() => onClose('closeButton')}
          >
            <IconCross className="icon-24" />
          </button>
        </header>
        {divider && <div className="modal__divider" />}
        <ModalLayerContext.Provider value={layer}>{children}</ModalLayerContext.Provider>
      </div>
    </div>
  );
}
