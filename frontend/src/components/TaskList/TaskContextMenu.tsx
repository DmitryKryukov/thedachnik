import { IconPencilFill } from '../Icons';
import { useTranslation } from '../../i18n/LangContext';
import { useSmartAnchor } from '../../hooks/useSmartAnchor';

const HORIZONTAL_OFFSET = 12;
const VERTICAL_OFFSET = 3;

interface TaskContextMenuProps {
  rect: DOMRect;
  canPaste?: boolean;
  /**
   * Показывать ли буферные пункты (вырезать/копировать/вставить).
   * Буфер — функция треков и колонок тегов: в разрезах «по трекам»
   * и «по тегам» меню открывается с ними, в секциях остальных
   * разрезов — без них.
   */
  withClipboard?: boolean;
  onClose: () => void;
  onEdit: () => void;
  /** Пункт «Добавить/Убрать из скоупа» (активная выборка). */
  scopeAction?: { inScope: boolean; onSelect: () => void };
  onCut?: () => void;
  onCopy?: () => void;
  onPaste?: () => void;
  onDuplicate: () => void;
  onExport: () => void;
  onArchive: () => void;
}

export function TaskContextMenu({
  rect,
  canPaste = true,
  withClipboard = true,
  onClose,
  onEdit,
  scopeAction,
  onCut,
  onCopy,
  onPaste,
  onDuplicate,
  onExport,
  onArchive,
}: TaskContextMenuProps) {
  const { t } = useTranslation();
  const { targetRef, style } = useSmartAnchor({
    anchor: {
      top: rect.top - VERTICAL_OFFSET,
      left: rect.left,
      bottom: rect.bottom - VERTICAL_OFFSET,
      right: rect.right,
    },
    placement: { side: 'right', align: 'start' },
    offset: HORIZONTAL_OFFSET,
  });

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
      ref={targetRef}
      className="task-context-menu"
      style={style ? { left: style.left, top: style.top } : { left: -9999, top: -9999 }}
      onClick={stop}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onEdit)}>
        <span className="task-context-menu__item-label">{t('taskMenu.edit')}</span>
        <IconPencilFill className="task-context-menu__item-icon icon-16" />
      </button>
      {scopeAction && (
        <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(scopeAction.onSelect)}>
          <span className="task-context-menu__item-label">
            {scopeAction.inScope ? t('menu.scopeRemove') : t('menu.scopeAdd')}
          </span>
        </button>
      )}
      <div className="task-context-menu__divider task-context-menu__divider--invisible" aria-hidden="true" />
      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onExport)}>
        <span className="task-context-menu__item-label">{t('taskMenu.export')}</span>
      </button>

      <div className="task-context-menu__divider" aria-hidden="true" />

      {withClipboard && (
        <>
          <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onCut ?? (() => {}))}>
            <span className="task-context-menu__item-label">{t('taskMenu.cut')}</span>
          </button>
          <div className="task-context-menu__divider task-context-menu__divider--invisible" aria-hidden="true" />
          <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onCopy ?? (() => {}))}>
            <span className="task-context-menu__item-label">{t('taskMenu.copy')}</span>
          </button>
          <div className="task-context-menu__divider task-context-menu__divider--invisible" aria-hidden="true" />
          <button
            type="button"
            className="task-context-menu__item"
            onPointerDown={stop}
            onClick={run(onPaste ?? (() => {}))}
            disabled={!canPaste}
          >
            <span className="task-context-menu__item-label">{t('taskMenu.paste')}</span>
          </button>
          <div className="task-context-menu__divider task-context-menu__divider--invisible" aria-hidden="true" />
        </>
      )}
      <button type="button" className="task-context-menu__item" onPointerDown={stop} onClick={run(onDuplicate)}>
        <span className="task-context-menu__item-label">{t('taskMenu.duplicate')}</span>
      </button>

      <div className="task-context-menu__divider" aria-hidden="true" />

      <button
        type="button"
        className="task-context-menu__item task-context-menu__item--danger"
        onPointerDown={stop}
        onClick={run(onArchive)}
      >
        <span className="task-context-menu__item-label">{t('taskMenu.archive')}</span>
      </button>
    </div>
  );
}