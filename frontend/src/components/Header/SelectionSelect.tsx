import { useLayoutEffect, useRef, useState } from 'react';
import { usePopover } from '../../hooks/usePopover';
import { useSmartAnchor } from '../../hooks/useSmartAnchor';
import { useTranslation } from '../../i18n/LangContext';
import type { SelectionData } from '../../domain/board/types';
import { boardRowVars, boardTriggerVars } from '../../utils/boardTint';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import type { TrackIcon } from '../../types/track';
import { IconChevronDownSmall, IconPencil, IconPlus, IconWholeBoard } from '../Icons';
import { SegmentedControl, type SegmentOption } from '../SegmentedControl/SegmentedControl';

interface SelectionSelectProps {
  selections: SelectionData[];
  selectionId: string;
  onSwitchWholeBoard: () => void;
  onSelect: (id: string) => void;
  onEdit: (id: string) => void;
  onCreate: () => void;
}

function NamedIcon({ icon, className }: { icon?: string; className?: string }) {
  if (!icon) return null;
  const Component = trackIconComponents[icon as TrackIcon];
  return Component ? <Component className={className} /> : null;
}

const ZERO_RECT = { top: 0, left: 0, bottom: 0, right: 0 };

// Селектор выборок (эталон ноябрьской сборки): сегментированный контрол
// «Вся доска»/имя выборки под логотипом; клик по сегменту выборки открывает
// меню выборок (переключение, правка, создание).
export function SelectionSelect({
  selections,
  selectionId,
  onSwitchWholeBoard,
  onSelect,
  onEdit,
  onCreate,
}: SelectionSelectProps) {
  const { t } = useTranslation();
  const {
    isOpen,
    close,
    handleClick,
    handleMouseEnter,
    handleMouseLeave,
    rootRef,
  } = usePopover({ hoverDelayMs: 500 });

  // Попап анкорится по сегменту выборки (эталон: замер при открытии —
  // работает и для hover-открытия, где rect на клике недоступен).
  const [anchorRect, setAnchorRect] = useState<DOMRect | null>(null);
  useLayoutEffect(() => {
    if (!isOpen) return;
    const segment = rootRef.current?.querySelector('input[value="selection"]')?.parentElement;
    if (segment) setAnchorRect(segment.getBoundingClientRect());
  }, [isOpen]);
  const { targetRef: popoverRef, style: popoverStyle } = useSmartAnchor({
    anchor: anchorRect ?? ZERO_RECT,
    placement: { side: 'bottom', align: 'start' },
    offset: 6,
    constrainSize: false,
  });

  // Последняя выбранная выборка: имя сегмента не «прыгает» на «Вся доска»
  // при сбросе (эталон помнит последнюю активную).
  const lastRef = useRef(selectionId);
  if (selectionId) lastRef.current = selectionId;
  const current = selectionId ? selections.find((item) => item.id === selectionId) : undefined;
  const remembered = lastRef.current ? selections.find((item) => item.id === lastRef.current) : undefined;
  const shown = current ?? remembered ?? selections[0];

  const someIcon = selections.some((selection) => selection.icon);

  const selectionOption: SegmentOption<'selection'> = {
    value: 'selection',
    label: shown ? shown.name : t('selection.newName'),
    icon: shown
      ? (shown.icon ? <NamedIcon icon={shown.icon} className="icon-20" /> : undefined)
      : <IconPlus className="icon-20" />,
    trailingIcon: shown ? <IconChevronDownSmall className="icon-16" /> : undefined,
    openMenu: () => {
      // Клик по сегменту выборки (эталон): меню и вход в показанную
      // выборку — из «Вся доска» возвращает последнюю активную.
      handleClick();
      if (shown) onSelect(shown.id);
    },
  };

  return (
    <div className="board-select" ref={rootRef} onMouseEnter={handleMouseEnter} onMouseLeave={handleMouseLeave}>
      <SegmentedControl
        value={selectionId ? 'selection' : 'whole'}
        options={[
          { value: 'whole', label: t('selection.wholeBoard'), icon: <IconWholeBoard className="icon-20" /> },
          selectionOption,
        ]}
        onChange={(value) => {
          if (value === 'whole') {
            close();
            onSwitchWholeBoard();
          }
        }}
        label={t('selection.segmentLabel')}
        className="board-select__segments"
      />

      {isOpen && (
        <>
          <div className="board-select__bridge" aria-hidden="true" />
          <div
            ref={popoverRef}
            className="board-select__popover"
            role="menu"
            style={popoverStyle ? { left: popoverStyle.left, top: popoverStyle.top } : undefined}
          >
            {selections.map((selection) => (
              <div
                key={selection.id}
                className={`board-select__row${selection.color ? ' board-select__row--tinted' : ''}`}
                style={selection.color ? { ...boardTriggerVars(selection.color), ...boardRowVars(selection.color) } : undefined}
              >
                <button
                  type="button"
                  className="board-select__switch"
                  role="menuitem"
                  onClick={() => {
                    close();
                    onSelect(selection.id);
                  }}
                >
                  {selection.icon
                    ? <NamedIcon icon={selection.icon} className="board-select__row-icon" />
                    : someIcon
                      ? <span className="board-select__row-icon" aria-hidden="true" />
                      : null}
                  <span className="board-select__row-label">{selection.name}</span>
                </button>
                <button
                  type="button"
                  className="board-select__edit"
                  aria-label={t('selection.editSelection')}
                  onClick={() => {
                    close();
                    onEdit(selection.id);
                  }}
                >
                  <IconPencil className="icon-16" />
                </button>
              </div>
            ))}
            {selections.length > 0 && <div className="user-menu__divider board-select__divider" aria-hidden="true" />}
            <button
              type="button"
              className="board-select__add"
              role="menuitem"
              onClick={() => {
                close();
                onCreate();
              }}
            >
              <span className="board-select__row-label">{t('selection.addSelection')}</span>
              <IconPlus className="board-select__add-icon icon-16" />
            </button>
          </div>
        </>
      )}
    </div>
  );
}
