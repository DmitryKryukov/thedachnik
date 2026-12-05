import { useSmartAnchor, AnchorRect } from '../../hooks/useSmartAnchor';
import { useTranslation } from '../../i18n/LangContext';

interface SectionEditTasksMenuProps {
  /** Якорь триггера «Правка задач» (getBoundingClientRect() пункта). */
  anchor: AnchorRect;
  /** Разрешена ли вставка (в буфере есть скопированные/вырезанные задачи). */
  canPaste: boolean;
  /** Пустая ли колонка: вырезать/копировать недоступны без задач. */
  isEmpty: boolean;
  onCut: () => void;
  onCopy: () => void;
  onPaste: () => void;
  onClose: () => void;
}

// Каскадный флайаут «Правка задач»: открывается из меню шапки колонки,
// располагается справа от якоря (с переворотом, когда не влезает во
// вьюпорт) и несёт буферные операции над всеми задачами колонки —
// вырезать, копировать, вставить. Как и меню сортировки, живёт, пока
// курсор на пункте-триггере, на подменю или в «треугольнике прицеливания»;
// увод курсора закрывает его мгновенно. Вырезать/копировать скрываются
// на пустой колонке, вставка задизейблена, пока буфер пуст.
export function SectionEditTasksMenu({
  anchor,
  canPaste,
  isEmpty,
  onCut,
  onCopy,
  onPaste,
  onClose,
}: SectionEditTasksMenuProps) {
  const { t } = useTranslation();
  const { targetRef, style, side } = useSmartAnchor({
    anchor,
    placement: { side: 'right', align: 'start' },
    offset: 6,
    constrainSize: false,
  });

  const run = (handler: () => void) => () => {
    onClose();
    handler();
  };

  return (
    <div
      ref={targetRef}
      className="track-edit-menu"
      role="menu"
      style={style ? { left: style.left, top: style.top } : { left: -9999, top: -9999 }}
      onKeyDown={(event) => { if (event.key === 'Escape') onClose(); }}
      onMouseDown={(event) => event.stopPropagation()}
      onPointerDown={(event) => event.stopPropagation()}
      onClick={(event) => event.stopPropagation()}
      onContextMenu={(event) => {
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <div
        className={`track-edit-menu__bridge track-edit-menu__bridge--${side}`}
        aria-hidden="true"
      />
      <div className="track-edit-menu__box">
        {!isEmpty && (
          <>
            <button
              type="button"
              className="track-menu__item"
              onClick={run(onCut)}
            >
              <span className="track-menu__item-label">{t('menu.cut')}</span>
            </button>
            <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          </>
        )}
        {!isEmpty && (
          <>
            <button
              type="button"
              className="track-menu__item"
              onClick={run(onCopy)}
            >
              <span className="track-menu__item-label">{t('menu.copy')}</span>
            </button>
            <div className="track-menu__divider track-menu__divider--invisible" aria-hidden="true" />
          </>
        )}
        <button
          type="button"
          className="track-menu__item"
          onClick={run(onPaste)}
          disabled={!canPaste}
        >
          <span className="track-menu__item-label">{t('menu.paste')}</span>
        </button>
      </div>
    </div>
  );
}