import { useEffect, useRef, useState } from 'react';
import { Assignee, DEFAULT_TASK_TYPE, ITask, TaskStatus } from '../../types/task';
import { useTranslation } from '../../i18n/LangContext';
import { taskTypeIcons } from '../Icons/taskTypeIcons';
import { IconFireFill } from '../Icons';
import { assigneeAvatars, assigneeColorClass, assigneeRotate } from '../../utils/assigneeAvatars';
import { tagRotate } from '../../utils/tagRotate';

interface TaskCardProps {
  task: ITask;
  onToggleStatus?: (id: string) => void;
}

export function TaskCard({ task, onToggleStatus }: TaskCardProps) {
  const { t } = useTranslation();
  const isClosed = task.status === TaskStatus.Closed;
  const title = task.title || t('task.untitled');
  const typeLabel = t(`type.${task.type ?? DEFAULT_TASK_TYPE}`);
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
        {task.tags && task.tags.length > 0 && (
          <div className="task__tags">
            {task.tags.map((tag, index) => (
              <span key={`${index}:${tag}`} className="tag task__tag" style={tagRotate(tag)}>
                {tag}
              </span>
            ))}
          </div>
        )}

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

        {task.assignees && task.assignees.length > 0 && (
          <div className="task__assignee">
            {task.assignees.map((name) => (
              <span
                key={name}
                className={`task__assignee-avatar${
                  assigneeColorClass[name as Assignee]
                    ? ` ${assigneeColorClass[name as Assignee]}`
                    : ''
                }`}
                style={assigneeRotate(name)}
                aria-hidden="true"
              >
                {assigneeAvatars[name as Assignee] ? (
                  <img src={assigneeAvatars[name as Assignee]} alt="" />
                ) : (
                  name.charAt(0)
                )}
              </span>
            ))}
          </div>
        )}
      </div>

      <input
        className="checkbox"
        type="checkbox"
        checked={isClosed}
        aria-label={t('task.toggleDoneAria')}
        onChange={() => onToggleStatus?.(task.id)}
        readOnly={!onToggleStatus}
      />

      {task.priority === 'major' && (
        <span className="task__priority" aria-label={t('task.priorityMajorAria')}>
          <IconFireFill className="icon-20" />
        </span>
      )}
    </>
  );
}