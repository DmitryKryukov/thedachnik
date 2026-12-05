import { useTranslation } from '../../i18n/LangContext';
import { LANGS } from '../../i18n/types';

// Опция «Язык» в настройках: два чипа 84px с короткими именами языка
// («Ру»/«En», имя языка не переводится). Оформление — общие классы
// .settings-chip модалки настроек.
export function LangSelect() {
  const { lang, setLang, t } = useTranslation();

  return (
    <div className="settings-field">
      <span className="settings-field__label">{t('settings.lang')}</span>
      <div className="settings-chip-group" role="radiogroup" aria-label={t('settings.lang')}>
        {LANGS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={lang === option}
            className={`settings-chip settings-chip--lang${
              lang === option ? ' settings-chip--active' : ''
            }`}
            onClick={() => setLang(option)}
          >
            {t(option === 'ru' ? 'lang.ruChip' : 'lang.enChip')}
          </button>
        ))}
      </div>
    </div>
  );
}
