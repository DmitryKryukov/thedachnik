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

// Опция «Тема» в настройках: подпись + три чипа 48px с иконками 28px
// (оформление — общие классы .settings-chip модалки настроек).
export function ThemeSelect({ value, onChange }: ThemeSelectProps) {
  const { t } = useTranslation();

  return (
    <div className="settings-field">
      <span className="settings-field__label">{t('theme.legend')}</span>
      <div className="settings-chip-group" role="radiogroup" aria-label={t('theme.legend')}>
        {THEME_MODES.map((mode) => {
          const Icon = themeIcons[mode];
          return (
            <label
              className={`settings-chip settings-chip--theme${
                value === mode ? ' settings-chip--active' : ''
              }`}
              key={mode}
            >
              <input
                className="chip__input"
                type="radio"
                name="theme"
                value={mode}
                aria-label={t(`theme.${mode}`)}
                checked={value === mode}
                onChange={() => onChange(mode)}
              />
              <Icon className="settings-chip__icon" />
            </label>
          );
        })}
      </div>
    </div>
  );
}
