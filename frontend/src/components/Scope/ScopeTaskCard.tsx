import { useEffect, useRef, useState } from 'react';
import type { ITask } from '../../types/task';
import type { ITag } from '../../types/tag';
import type { IType } from '../../types/type';
import type { ITrack } from '../../types/track';
import type { IAssignee } from '../../types/assignee';
import { useTranslation } from '../../i18n/LangContext';
import { useBigAssigneeIndicators } from '../../hooks/useBigAssigneeIndicators';
import { assigneePortrait, assigneeRotate, assigneeLetterColor } from '../../utils/assigneeAvatars';
import { tagRotate } from '../../utils/tagRotate';
import { trackIconComponents } from '../Icons/trackIconRegistry';
import { IconFireFill } from '../Icons';

interface ScopeTaskCardProps {
  task: ITask;
  tags?: ITag[];
  types?: IType[];
  tracks?: ITrack[];
  assignees?: IAssignee[];
  /** Огонёк приоритета (планирование скоупа). */
  showPriority?: boolean;
  /** Строка «тип · трек» (планирование и карточки-призраки). */
  withTrack?: boolean;
}

/**
 * Содержимое карточки в списке скоупа и планировании (эталон ноябрьской
 * сборки): чипы тегов, заголовок, строка типа с треком, исполнители.
 */
export function ScopeTaskCard({ task, tags, types, tracks, assignees, showPriority, withTrack }: ScopeTaskCardProps) {
  const { t } = useTranslation();
  const { bigAssigneeIndicators } = useBigAssigneeIndicators();
  const typeEntity = task.type
    ? types?.find((item) => !item.archived && item.name.toLowerCase() === task.type!.toLowerCase())
    : undefined;
  const TypeIcon = typeEntity?.icon ? trackIconComponents[typeEntity.icon] : null;
  const track = withTrack ? tracks?.find((item) => item.id === task.trackId) : undefined;
  const TrackIcon = track?.icon ? trackIconComponents[track.icon] : null;
  const trackNameRef = useRef<HTMLSpanElement>(null);
  const [trackNameOverflow, setTrackNameOverflow] = useState(false);
  useEffect(() => {
    const element = trackNameRef.current;
    if (element) setTrackNameOverflow(element.scrollWidth > element.clientWidth + 1);
  }, [track?.name]);

  return (
    <>
      {task.tags && task.tags.length > 0 && (
        <div className="task__tags">
          {task.tags.map((tag, index) => {
            const entity = tags?.find((item) => !item.archived && item.name.toLowerCase() === tag.toLowerCase());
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

      <div className="scope-drawer__task-title">{task.title || t('task.untitled')}</div>

      <div className="scope-drawer__task-type">
        {TypeIcon && <TypeIcon className="scope-drawer__task-type-icon" aria-hidden="true" />}
        <span className="scope-drawer__task-type-label">{task.type || t('cut.withoutType')}</span>
        {track && (
          <>
            <span className="task__meta-separator" aria-hidden="true">·</span>
            {TrackIcon && <TrackIcon className="task__track-icon" aria-hidden="true" />}
            <span
              ref={trackNameRef}
              className={`task__track-name${trackNameOverflow ? ' task__track-name--overflow' : ''}`}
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
                  color: assigneeLetterColor(entity?.color),
                }}
                aria-hidden="true"
              >
                {bigAssigneeIndicators
                  ? portrait ? <img src={portrait} alt="" /> : letter
                  : entity?.avatar?.startsWith('data:') ? <img src={entity.avatar} alt="" /> : null}
              </span>
            );
          })}
        </div>
      )}

      {showPriority && task.priority === 'major' && (
        <span className="task__priority" aria-label={t('task.priorityMajorAria')}>
          <IconFireFill className="scope-planning__priority-icon" />
        </span>
      )}
    </>
  );
}
