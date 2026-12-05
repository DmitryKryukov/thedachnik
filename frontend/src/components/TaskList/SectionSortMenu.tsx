import { TrackSort } from '../../types/track';
import { useSmartAnchor, AnchorRect } from '../../hooks/useSmartAnchor';
import { useTranslation } from '../../i18n/LangContext';

interface SectionSortMenuProps {
  /** Якорь триггера (обычно getBoundingClientRect() пункта/кнопки). */
  anchor: AnchorRect;
  /** Опции, скрытые для текущего разреза (поле разреза не сортирует им). */
  hiddenSorts?: TrackSort[];
  onMouseEnter?: () => void;
  onMouseLeave?: () => void;
  /** Одноразовое физическое переупорядочивание задач секции. */
  onApply: (sort: TrackSort) => void;
  onClose: () => void;
}

const SORT_OPTIONS: { sort: TrackSort; labelKey: 'sort.newest' | 'sort.oldest' | 'sort.alpha' | 'sort.assignee' }[] = [
  { sort: 'new', labelKey: 'sort.newest' },
  { sort: 'old', labelKey: 'sort.oldest' },
  { sort: 'alpha', labelKey: 'sort.alpha' },
  { sort: 'assignee', labelKey: 'sort.assignee' },
];

// Каскадный флайаут сортировки: открывается из меню трека или с иконки
// в шапке секции, располагается справа от якоря (с переворотом, когда
// не влезает во вьюпорт). Пока курсор на пункте-триггере, на самом
// подменю или в «треугольнике прицеливания» между ними, подменю открыто;
// увод курсора на другой пункт первого уровня или строго вниз закрывает
// его мгновенно (родительское меню остаётся открытым). Также закрывается
// по клику мимо, скроллу, Escape или выбору опции.
export function SectionSortMenu({
  anchor,
  hiddenSorts = [],
  onMouseEnter,
  onMouseLeave,
  onApply,
  onClose,
}: SectionSortMenuProps) {
  const { t } = useTranslation();
  const { targetRef, style, side } = useSmartAnchor({
    anchor,
    placement: { side: 'right', align: 'start' },
    offset: 6,
    constrainSize: false,
  });

  return (
    <div
      ref={targetRef}
      className="track-sort-menu"
      role="menu"
      style={style ? { left: style.left, top: style.top } : { left: -9999, top: -9999 }}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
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
        className={`track-sort-menu__bridge track-sort-menu__bridge--${side}`}
        aria-hidden="true"
      />
      <div className="track-sort-menu__box">
        {SORT_OPTIONS.filter(({ sort }) => !hiddenSorts.includes(sort)).map(
          ({ sort, labelKey }) => (
            <button
              type="button"
              className="track-menu__item"
              key={sort}
              onClick={() => onApply(sort)}
            >
              <span className="track-menu__item-label">{t(labelKey)}</span>
            </button>
          ),
        )}
      </div>
    </div>
  );
}
