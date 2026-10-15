import { TASK_PRIORITIES, TaskPriority, taskPriorityLabels } from '../../types/task';
import { IconFire } from '../Icons';

interface TaskPrioritySelectProps {
  value: TaskPriority;
  onChange: (value: TaskPriority) => void;
}

export function TaskPrioritySelect({ value, onChange }: TaskPrioritySelectProps) {
  return (
    <div className="priority-select" role="radiogroup" aria-label="Приоритет">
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
            {taskPriorityLabels[priority]}
          </span>
          {priority === 'major' && <IconFire className="priority-select__fire" />}
        </button>
      ))}
    </div>
  );
}
