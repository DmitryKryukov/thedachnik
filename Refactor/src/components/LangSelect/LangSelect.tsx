import { useTranslation } from '../../i18n/LangContext';
import { LANGS } from '../../i18n/types';

// Опция «Язык» в настройках: два чипа — «Русский» и «English» (имя языка
// не переводится). Оформление чипов — как у выбора приоритета задачи:
// классы .priority-select__chip с активным модификатором --chip-active.
export function LangSelect() {
  const { lang, setLang, t } = useTranslation();

  return (
    <fieldset className="theme-select">
      <legend className="theme-select__legend">{t('settings.lang')}</legend>
      <div className="priority-select" role="radiogroup" aria-label={t('settings.lang')}>
        {LANGS.map((option) => (
          <button
            key={option}
            type="button"
            role="radio"
            aria-checked={lang === option}
            className={`priority-select__chip${
              lang === option ? ' priority-select__chip--active' : ''
            }`}
            onClick={() => setLang(option)}
          >
            <span className="priority-select__label">
              {t(option === 'ru' ? 'lang.ru' : 'lang.en')}
            </span>
          </button>
        ))}
      </div>
    </fieldset>
  );
}
