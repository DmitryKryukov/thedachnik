import { TASK_PRIORITIES, TaskPriority } from '../../types/task';
import { useTranslation } from '../../i18n/LangContext';
import { IconFire } from '../Icons';

interface TaskPrioritySelectProps {
  value: TaskPriority;
  onChange: (value: TaskPriority) => void;
}

export function TaskPrioritySelect({ value, onChange }: TaskPrioritySelectProps) {
  const { t } = useTranslation();
  return (
    <div className="priority-select" role="radiogroup" aria-label={t('priority.aria')}>
      {TASK_PRIORITIES.map((priority) => (
        <button
          key={priority}
          type="button"
          role="radio"
          aria-checked={priority === value}
          className={`priority-select__chip${
            priority === value ? ' priority-select__chip--active' : ''
          }`}
          onClick={() => onChange(priority)}
        >
          <span className="priority-select__label">
            {t(`priority.${priority}`)}
          </span>
          {priority === 'major' && <IconFire className="priority-select__fire" />}
        </button>
      ))}
    </div>
  );
}
