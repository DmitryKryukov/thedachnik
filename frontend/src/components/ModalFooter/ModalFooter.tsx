import { ReactNode } from 'react';

interface ModalFooterProps {
  className?: string;
  children: ReactNode;
}

// Единый футер модалки: прижат к низу и не скроллится вместе с контентом
// (стили .modal-footer в styles/modals/_footer.scss). Живёт внутри
// скролл-контейнера .modal-content, закреплён fixed относительно .modal.
// Все модалки рендерят одинаковый
// <footer class="modal-footer">, а содержимое — кнопки, иконку удаления —
// передают как children. Так кнопка «Сохранить» выглядит одинаково во всех
// модалках, а модификатор (например, modal-footer--edit) передаётся через
// className.
export function ModalFooter({ className, children }: ModalFooterProps) {
  return (
    <footer className={`modal-footer${className ? ` ${className}` : ''}`}>
      {children}
    </footer>
  );
}
