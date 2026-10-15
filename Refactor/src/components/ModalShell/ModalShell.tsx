import { ReactNode, useEffect, useRef } from 'react';
import { IconCross } from '../Icons';

interface ModalShellProps {
  open: boolean;
  title: string;
  onClose: () => void;
  divider?: boolean;
  instantOverlay?: boolean;
  children: ReactNode;
}

export function ModalShell({
  open,
  title,
  onClose,
  divider,
  instantOverlay,
  children,
}: ModalShellProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (wrapperRef.current) {
      wrapperRef.current.inert = !open;
    }
  }, [open]);

  return (
    <div
      ref={wrapperRef}
      className={`modal-wrapper${open ? ' modal-wrapper--open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={title}
      aria-hidden={!open}
    >
      <div
        className="modal-wrapper__overlay"
        onClick={onClose}
        style={
          instantOverlay
            ? { backgroundColor: 'var(--modal-overlay)', transition: 'none' }
            : undefined
        }
      />
      <div className="modal">
        <header className="modal-header">
          <h2 className="modal__title">{title}</h2>
          <button
            type="button"
            className="modal__close"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <IconCross className="icon-24" />
          </button>
        </header>
        {divider && <div className="modal__divider" />}
        {children}
      </div>
    </div>
  );
}
