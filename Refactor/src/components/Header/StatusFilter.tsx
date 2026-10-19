import { getTaskStatuses, TaskStatus } from '../../types/task';
import { useTranslation } from '../../i18n/LangContext';

interface StatusFilterProps {
  value: TaskStatus | '';
  onChange: (value: TaskStatus | '') => void;
}

const optionClass = 'chip';

export function StatusFilter({ value, onChange }: StatusFilterProps) {
  const { t } = useTranslation();
  return (
    <div className="main-header__status-filter-wrapper">
      <fieldset className="main-header__status-filter-set">
        <label className={optionClass}>
          <input
            className="chip__input filter-status-input"
            type="radio"
            name="statusFilter"
            value=""
            checked={value === ''}
            onChange={() => onChange('')}
          />
          <span className="chip__text">{t('filter.all')}</span>
        </label>

        {getTaskStatuses().map((status) => (
          <label className={optionClass} key={status}>
            <input
              className="chip__input filter-status-input"
              type="radio"
              name="statusFilter"
              value={status}
              checked={value === status}
              onChange={() => onChange(status)}
            />
            <span className="chip__text">{t(status === TaskStatus.Open ? 'filter.open' : 'filter.closed')}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}