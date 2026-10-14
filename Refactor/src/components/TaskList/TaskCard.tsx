import { useEffect, useRef, useState } from 'react';
import { DEFAULT_TASK_TYPE, ITask, TaskStatus, taskTypeLabels } from '../../types/task';
import { relativeTimeFormat } from '../../utils/date';
import { IconDeadline, IconShapeRhombus } from '../Icons';

interface TaskCardProps {
  task: ITask;
  now: Date;
  onToggleStatus?: (id: string) => void;
}

export function TaskCard({ task, now, onToggleStatus }: TaskCardProps) {
  const isClosed = task.status === TaskStatus.Closed;
  const title = task.title || 'Без названия';
  const typeLabel = taskTypeLabels[task.type ?? DEFAULT_TASK_TYPE];

  const titleRef = useRef<HTMLHeadingElement>(null);
  const [isTitleOverflow, setIsTitleOverflow] = useState(false);

  useEffect(() => {
    const element = titleRef.current;
    if (!element) return;
    const check = () => {
      const delta = element.scrollHeight - element.clientHeight;
      setIsTitleOverflow(delta > 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    return () => observer.disconnect();
  }, [title]);

  return (
    <>
      <div className="task-info">
        <h3
          ref={titleRef}
          className={`task__title${isTitleOverflow ? ' task__title--overflow' : ''}`}
        >
          {title}
        </h3>

        {task.description && (
          <div className="task__description">{task.description}</div>
        )}

        <div className="task__type">
          <IconShapeRhombus className="task__type-icon" />
          <span className="task__type-label">{typeLabel}</span>
        </div>

        {task.dueDate && (
          <div className="task-due-date">
            <span className="task-due-date__text">
              {relativeTimeFormat(task.dueDate, now)}
            </span>
            <IconDeadline />
          </div>
        )}
      </div>

      <input
        className="checkbox"
        type="checkbox"
        checked={isClosed}
        aria-label="Отметить задачу выполненной"
        onChange={() => onToggleStatus?.(task.id)}
        readOnly={!onToggleStatus}
      />
    </>
  );
}