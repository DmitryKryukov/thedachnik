import { IconPencilFill } from '../Icons';

interface TaskContextMenuProps {
  x: number;
  y: number;
  onClose: () => void;
  onEdit: () => void;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onDuplicate: () => void;
  onArchive: () => void;
}

export function TaskContextMenu({
  x,
  y,
  onClose,
  onEdit,
  onCut,
  onCopy,
  onPaste,
  onDuplicate,
  onArchive,
}: TaskContextMenuProps) {
  const stop = (event: React.MouseEvent) => {
    event.stopPropagation();
    event.preventDefault();
  };

  const run = (handler: () => void) => () => {
    onClose();
    handler();
  };

  return (
    <div
      className="task-context-menu"
      style={{ left: x, top: y }}
      onClick={stop}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onEdit)}>
        <span className="task-context-menu__item-label">Редактировать задачу</span>
        <IconPencilFill className="task-context-menu__item-icon" />
      </button>

      <div className="task-context-menu__divider" aria-hidden="true" />

      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onCut)}>
        <span className="task-context-menu__item-label">Вырезать задачу</span>
      </button>
      <div className="task-context-menu__divider task-context-menu__divider--invisible" aria-hidden="true" />
      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onCopy)}>
        <span className="task-context-menu__item-label">Копировать</span>
      </button>
      <div className="task-context-menu__divider task-context-menu__divider--invisible" aria-hidden="true" />
      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onPaste)}>
        <span className="task-context-menu__item-label">Вставить</span>
      </button>
      <div className="task-context-menu__divider task-context-menu__divider--invisible" aria-hidden="true" />
      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onDuplicate)}>
        <span className="task-context-menu__item-label">Дублировать</span>
      </button>

      <div className="task-context-menu__divider" aria-hidden="true" />

      <button
        type="button"
        className="task-context-menu__item task-context-menu__item--danger"
        onPointerDown={stop}
        onClick={run(onArchive)}
      >
        <span className="task-context-menu__item-label">Архивировать</span>
      </button>
    </div>
  );
}