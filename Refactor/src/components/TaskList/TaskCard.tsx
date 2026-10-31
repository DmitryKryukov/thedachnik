import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ITask, TaskStatus } from '../../types/task';
import { useTranslation } from '../../i18n/LangContext';
import { IconFireFill } from '../Icons';
import { assigneePortrait, assigneeRotate, assigneeLetterColor } from '../../utils/assigneeAvatars';
import { tagRotate } from '../../utils/tagRotate';
import { useBigAssigneeIndicators } from '../../hooks/useBigAssigneeIndicators';
import type { ITrack } from '../../types/track';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';
import { trackIconComponents } from '../Icons/trackIconRegistry';

interface TaskCardProps {
  task: ITask;
  track?: ITrack;
  /** Сущности тегов: у чипов с иконкой она выводится перед именем. */
  tags?: ITag[];
  /** Сущности типов: у чипа типа с иконкой она выводится перед именем. */
  types?: IType[];
  /** Сущности исполнителей: портрет, цвет и ротация бейджа по id. */
  assignees?: IAssignee[];
  onToggleStatus?: (id: string) => void;
}

export function TaskCard({ task, track, tags, types, assignees, onToggleStatus }: TaskCardProps) {
  const { t } = useTranslation();
  const { bigAssigneeIndicators } = useBigAssigneeIndicators();
  const isClosed = task.status === TaskStatus.Closed;
  const title = task.title || t('task.untitled');
  const typeLabel = task.type ? task.type : t('cut.withoutType');
  // Иконка чипа типа — у сущности; сопоставление без учёта регистра.
  const typeEntity = task.type
    ? types?.find((item) => !item.archived && item.name.toLowerCase() === task.type!.toLowerCase())
    : undefined;
  const TypeEntityIcon = typeEntity?.icon ? trackIconComponents[typeEntity.icon] : null;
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
          {TypeEntityIcon && <TypeEntityIcon className="task__type-icon icon-12" />}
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
          <div
            className={`task__assignee${bigAssigneeIndicators ? '' : ' task__assignee--mini'}${
              task.priority === 'major' ? ' task__assignee--major' : ''
            }`}
          >
            {task.assignees.map((id) => {
              // Бейдж строится по сущности: цвет — на сущности, портрет —
              // загруженная картинка или ассет сида; без сущности остаётся
              // нейтральное пятно (ссылки на архивных не бывает).
              const entity = assignees?.find((item) => item.id === id);
              const portrait = entity ? assigneePortrait(entity) : undefined;
              const letter = entity?.name.charAt(0);
              return (
                <span
                  key={id}
                  className="task__assignee-avatar"
                  style={{
                    ...(entity?.color ? { ['--assignee-color' as string]: `var(--track-${entity.color})` } : {}),
                    ...assigneeRotate(entity),
                    // Буква без фото — контраст по яркости фоновой плашки.
                    color: assigneeLetterColor(entity?.color),
                  }}
                  aria-hidden="true"
                >
                  {bigAssigneeIndicators
                    // Большие индикаторы: обычный портрет (картинка/буква).
                    ? portrait ? <img src={portrait} alt="" /> : letter
                    // Мини-индикаторы: картинка только у загруженных
                    // портретов (data URL); сидовые ссылки и ассеты
                    // остаются цветовыми пятнами.
                    : entity?.avatar?.startsWith('data:') ? <img src={entity.avatar} alt="" /> : null}
                </span>
              );
            })}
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
