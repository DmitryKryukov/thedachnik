import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Assignee, ITask, TaskStatus } from '../../types/task';
import { useTranslation } from '../../i18n/LangContext';
import { taskTypeIcons } from '../Icons/taskTypeIcons';
import { IconFireFill } from '../Icons';
import { assigneeAvatars, assigneeColorClass, assigneeRotate } from '../../utils/assigneeAvatars';
import { tagRotate } from '../../utils/tagRotate';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import { trackIconComponents } from '../Icons/trackIconRegistry';

interface TaskCardProps {
  task: ITask;
  track?: ITrack;
  /** Сущности тегов: у чипов с иконкой она выводится перед именем. */
  tags?: ITag[];
  onToggleStatus?: (id: string) => void;
}

export function TaskCard({ task, track, tags, onToggleStatus }: TaskCardProps) {
  const { t } = useTranslation();
  const isClosed = task.status === TaskStatus.Closed;
  const title = task.title || t('task.untitled');
  const typeLabel = task.type ? t(`type.${task.type}`) : t('cut.withoutType');
  const TypeIcon = task.type ? taskTypeIcons[task.type] : null;
  const TrackIcon = track ? trackIconComponents[track.icon ?? 'folder'] : null;

  const titleRef = useRef<HTMLHeadingElement>(null);
  const tagsRef = useRef<HTMLDivElement>(null);
  const trackNameRef = useRef<HTMLSpanElement>(null);
  const [isTitleOverflow, setIsTitleOverflow] = useState(false);
  const [isTrackNameOverflow, setIsTrackNameOverflow] = useState(false);

  useLayoutEffect(() => {
    const element = trackNameRef.current;
    if (!element) return;
    let active = true;
    const check = () => {
      if (active) setIsTrackNameOverflow(element.scrollWidth > element.clientWidth + 1);
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(element);
    document.fonts?.ready.then(check);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [track?.name]);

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

  useLayoutEffect(() => {
    const list = tagsRef.current;
    if (!list) return;
    const tags = list.querySelectorAll<HTMLElement>('.task__tag');
    let active = true;
    const check = () => {
      if (!active) return;
      tags.forEach((tag) => {
        tag.classList.toggle('task__tag--overflow', tag.scrollWidth > tag.clientWidth + 1);
      });
    };
    check();
    const observer = new ResizeObserver(check);
    observer.observe(list);
    tags.forEach((tag) => observer.observe(tag));
    document.fonts?.ready.then(check);
    return () => {
      active = false;
      observer.disconnect();
    };
  }, [task.tags]);

  return (
    <>
      <div className="task-info">
        {task.tags && task.tags.length > 0 && (
          <div ref={tagsRef} className="task__tags">
            {task.tags.map((tag, index) => {
              // Иконка — у сущности тега; сопоставление без учёта регистра.
              const entity = tags?.find((item) => !item.archived &&
                item.name.toLowerCase() === tag.toLowerCase());
              const TagIcon = entity?.icon ? trackIconComponents[entity.icon] : null;
              return (
                <span key={`${index}:${tag}`} className="tag task__tag" style={tagRotate(tag)}>
                  {TagIcon && <TagIcon className="task__tag-icon" aria-hidden="true" />}
                  {tag}
                </span>
              );
            })}
          </div>
        )}

        <h3
          ref={titleRef}
          className={`task__title${isTitleOverflow ? ' task__title--overflow' : ''}`}
        >
          {title}
        </h3>

        <div className="task__type">
          {TypeIcon && <TypeIcon className="task__type-icon icon-12" />}
          <span className="task__type-label">{typeLabel}</span>
          {track && TrackIcon && (
            <>
              <span className="task__meta-separator" aria-hidden="true">·</span>
              <TrackIcon className="task__track-icon icon-12" aria-hidden="true" />
              <span
                ref={trackNameRef}
                className={`task__track-name${isTrackNameOverflow ? ' task__track-name--overflow' : ''}`}
              >{track.name}</span>
            </>
          )}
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
