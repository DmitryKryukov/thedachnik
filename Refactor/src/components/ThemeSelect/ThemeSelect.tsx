import type { ComponentType, SVGProps } from 'react';
import { THEME_MODES, ThemeMode } from '../../types/theme';
import { useTranslation } from '../../i18n/LangContext';
import { IconMoon, IconSun, IconSystem } from '../Icons';

const themeIcons: Record<ThemeMode, ComponentType<SVGProps<SVGSVGElement>>> = {
  system: IconSystem,
  light: IconSun,
  dark: IconMoon,
};

interface ThemeSelectProps {
  value: ThemeMode;
  onChange: (value: ThemeMode) => void;
}

export function ThemeSelect({ value, onChange }: ThemeSelectProps) {
  const { t } = useTranslation();

  return (
    <fieldset className="theme-select">
      <legend className="theme-select__legend">{t('theme.legend')}</legend>
      <div className="theme-select__options">
        {THEME_MODES.map((mode) => {
          const Icon = themeIcons[mode];
          return (
            <label className="theme-select__option" key={mode}>
              <input
                className="theme-select__input"
                type="radio"
                name="theme"
                value={mode}
                checked={value === mode}
                onChange={() => onChange(mode)}
              />
              <Icon className="theme-select__icon icon-40" />
              <span className="theme-select__label">{t(`theme.${mode}`)}</span>
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
