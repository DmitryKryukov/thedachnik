import { TRACK_COLORS, TRACK_ICONS, TrackColor, TrackIcon } from '../../types/track';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { useTranslation } from '../../i18n/LangContext';

interface TrackAppearanceProps {
  color?: TrackColor;
  icon?: TrackIcon;
  onColorChange: (color?: TrackColor) => void;
  onIconChange: (icon?: TrackIcon) => void;
}

export function TrackAppearance({
  color,
  icon,
  onColorChange,
  onIconChange,
}: TrackAppearanceProps) {
  const { t } = useTranslation();
  return (
    <div className="track-appearance">
      <div className="track-appearance__section">
        <span className="track-appearance__label">{t('appearance.icon')}</span>
        <div className="track-appearance__grid">
          <button
            type="button"
            aria-pressed={icon === undefined}
            className={`track-appearance__chip track-appearance__chip--none${
              icon === undefined ? ' track-appearance__chip--selected' : ''
            }`}
            onClick={() => onIconChange(undefined)}
          >
            {t('appearance.noIcon')}
          </button>
          {TRACK_ICONS.map((id) => {
            const Icon = trackIconComponents[id];
            return (
              <button
                key={id}
                type="button"
                aria-pressed={icon === id}
                className={`track-appearance__chip track-appearance__chip--icon${
                  icon === id ? ' track-appearance__chip--selected' : ''
                }`}
                onClick={() => onIconChange(id)}
              >
                <Icon className="track-appearance__chip-icon icon-24" />
              </button>
            );
          })}
        </div>
      </div>

      <div className="track-appearance__section">
        <span className="track-appearance__label">{t('appearance.color')}</span>
        <div className="track-appearance__row">
          <button
            type="button"
            aria-pressed={color === undefined}
            className={`track-appearance__chip track-appearance__chip--color${
              color === undefined ? ' track-appearance__chip--selected' : ''
            }`}
            onClick={() => onColorChange(undefined)}
          >
            <span
              className="track-appearance__chip-swatch track-appearance__chip-swatch--default"
              aria-hidden="true"
            />
          </button>
          {TRACK_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={color === c}
              className={`track-appearance__chip track-appearance__chip--color${
                color === c ? ' track-appearance__chip--selected' : ''
              }`}
              onClick={() => onColorChange(c)}
            >
              <span
                className="track-appearance__chip-swatch"
                style={{ background: `var(--track-${c})` }}
                aria-hidden="true"
              />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}