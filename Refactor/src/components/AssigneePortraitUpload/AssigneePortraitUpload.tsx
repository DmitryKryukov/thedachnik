import { useRef } from 'react';
import { IconPhotoAdd, IconPortraitClear, IconPortraitEdit } from '../Icons';
import { useTranslation } from '../../i18n/LangContext';
import { assigneeAvatarSrc } from '../../utils/assigneeAvatars';
import type { TrackColor } from '../../types/track';

interface AssigneePortraitUploadProps {
  /** Текущий портрет сущности (data URL или ссылка `seed:<id>`) или
      undefined — превью-заглушка. */
  avatar?: string;
  /** Выбранный цвет сущности: фон заполненного превью следует за ним. */
  color?: TrackColor;
  /** Мутабельный реф скрытого file-input: драг картинки на окно и
      кнопка правки кликают по нему программно. */
  inputRef: { current: HTMLInputElement | null };
  onFileChange: (file: File | null) => void;
  /** Сброс портрета до заглушки (крестик над превью). */
  onClear: () => void;
}

// Загрузчик портрета исполнителя — по макету модалки исполнителя
// (узлы 540-11267 / 540-15196): превью 80×100 слева, справа подпись
// «Аватар исполнителя» с ограничениями. Пустое превью — кнопка выбора
// файла; с картинкой — Clear (сброс) сверху и Edit (замена) снизу.
// Ограничения — рекомендация без JS-валидации: принимаем то, что дал
// браузер (accept — подсказка файлового диалога).
export function AssigneePortraitUpload({ avatar, color, inputRef, onFileChange, onClear }: AssigneePortraitUploadProps) {
  const { t } = useTranslation();
  const clickRef = useRef<HTMLInputElement | null>(null);
  const colorStyle = color
    ? { ['--assignee-upload-color' as string]: `var(--track-${color})` }
    : undefined;
  const image = assigneeAvatarSrc(avatar);
  return (
    <div className="assignee-upload">
      {image ? (
        <div className="assignee-upload__preview assignee-upload__preview--filled" style={colorStyle}>
          <img className="assignee-upload__image" src={image} alt="" />
          <div className="assignee-upload__actions">
            <button
              type="button"
              className="assignee-upload__action"
              aria-label={t('assignee.clearAvatar')}
              title={t('assignee.clearAvatar')}
              onClick={onClear}
            >
              <IconPortraitClear className="assignee-upload__action-icon" />
            </button>
            <button
              type="button"
              className="assignee-upload__action"
              aria-label={t('assignee.editAvatar')}
              title={t('assignee.editAvatar')}
              onClick={() => clickRef.current?.click()}
            >
              <IconPortraitEdit className="assignee-upload__action-icon" />
            </button>
          </div>
        </div>
      ) : (
        <button
          type="button"
          className="assignee-upload__preview assignee-upload__preview--empty"
          aria-label={t('assignee.editAvatar')}
          onClick={() => clickRef.current?.click()}
        >
          <IconPhotoAdd className="assignee-upload__placeholder-icon" />
        </button>
      )}
      <div className="assignee-upload__hint">
        <p className="assignee-upload__hint-title">{t('assignee.avatarTitle')}</p>
        <p className="assignee-upload__hint-text">{t('assignee.avatarConstraints')}</p>
      </div>
      <input
        ref={(node) => {
          inputRef.current = node;
          clickRef.current = node;
        }}
        className="assignee-upload__input"
        type="file"
        accept="image/png,image/jpeg,image/webp"
        onChange={(event) => {
          onFileChange(event.target.files?.[0] ?? null);
          event.target.value = '';
        }}
      />
    </div>
  );
}
