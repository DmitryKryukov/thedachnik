import { useEffect, useRef, useState } from 'react';
import { Assignee, DEFAULT_TASK_TYPE, ITask, TaskStatus, taskTypeLabels } from '../../types/task';
import { taskTypeIcons } from '../Icons/taskTypeIcons';
import { IconFireFill } from '../Icons';
import { assigneeAvatars, assigneeColorClass, assigneeRotate } from '../../utils/assigneeAvatars';

interface TaskCardProps {
  task: ITask;
  onToggleStatus?: (id: string) => void;
}

export function TaskCard({ task, onToggleStatus }: TaskCardProps) {
  const isClosed = task.status === TaskStatus.Closed;
  const title = task.title || 'Без названия';
  const typeLabel = taskTypeLabels[task.type ?? DEFAULT_TASK_TYPE];
  const TypeIcon = taskTypeIcons[task.type ?? DEFAULT_TASK_TYPE];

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

        <div className="task__type">
          <TypeIcon className="task__type-icon icon-12" />
          <span className="task__type-label">{typeLabel}</span>
        </div>

        {task.assignee && (
          <div className="task__assignee">
            <span
              className={`task__assignee-avatar${
                assigneeColorClass[task.assignee as Assignee]
                  ? ` ${assigneeColorClass[task.assignee as Assignee]}`
                  : ''
              }`}
              style={assigneeRotate(task.assignee)}
              aria-hidden="true"
            >
              {assigneeAvatars[task.assignee as Assignee] ? (
                <img
                  src={assigneeAvatars[task.assignee as Assignee]}
                  alt=""
                />
              ) : (
                task.assignee.charAt(0)
              )}
            </span>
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

      {task.priority === 'major' && (
        <span className="task__priority" aria-label="Мажорный приоритет">
          <IconFireFill className="icon-20" />
        </span>
      )}
    </>
  );
}