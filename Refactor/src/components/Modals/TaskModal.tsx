import { FormEvent, useEffect, useRef, useState } from 'react';
import { DEFAULT_TASK_TYPE, ITask, TaskDraft, TaskType } from '../../types/task';
import { formatDate, parseFormattedDateTime } from '../../utils/date';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { TaskTypeSelect } from '../TaskTypeSelect/TaskTypeSelect';
import { IconDeadline, IconTrash } from '../Icons';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';

interface TaskModalProps {
  open: boolean;
  task: ITask | null;
  onClose: () => void;
  onSubmit: (draft: TaskDraft) => void;
  onDelete: (id: string) => void;
  instantOverlay?: boolean;
}

export function TaskModal({ open, task, onClose, onSubmit, onDelete, instantOverlay }: TaskModalProps) {
  const isEditing = task !== null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<TaskType>(DEFAULT_TASK_TYPE);
  const [hasDeadline, setHasDeadline] = useState(false);
  const [dueDateValue, setDueDateValue] = useState('');
  const [isTitleInvalid, setIsTitleInvalid] = useState(false);

  const prevOpenRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement>(null);

  useModalFocus({ open, onClose, firstFieldRef: titleInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setTitle(task?.title ?? '');
      setDescription(task?.description ?? '');
      setType(task?.type ?? DEFAULT_TASK_TYPE);
      setHasDeadline(Boolean(task?.dueDate));
      setDueDateValue(task?.dueDate ? formatDate(task.dueDate) : '');
      setIsTitleInvalid(false);
    }
    prevOpenRef.current = open;
  }, [open, task]);

  const modalTitle = isEditing ? 'Редактировать задачу' : 'Новая задача';
  const submitLabel = isEditing ? 'Сохранить задачу' : 'Добавить задачу';

  const handleSubmit = () => {
    const trimmedTitle = title.trim();
    if (isEditing && !trimmedTitle) {
      setIsTitleInvalid(true);
      titleInputRef.current?.focus({ preventScroll: true });
      return;
    }

    onSubmit({
      title: trimmedTitle,
      description: description.trim(),
      type,
      dueDate:
        hasDeadline && dueDateValue
          ? parseFormattedDateTime(dueDateValue)
          : undefined,
    });
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleDelete = () => {
    if (!task) return;
    onDelete(task.id);
    onClose();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit);

  return (
    <ModalShell open={open} title={modalTitle} onClose={onClose} instantOverlay={instantOverlay}>
      <form
        className="modal-content"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <fieldset className="modal-content-group">
          <FormField>
            <div className="field-fade">
              <input
                ref={titleInputRef}
                className={`input${isTitleInvalid ? ' input--error' : ''}`}
                placeholder="Название"
                required={isEditing}
                autoComplete="off"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (event.target.value.trim()) setIsTitleInvalid(false);
                }}
              />
            </div>
          </FormField>

          <FormField>
            <textarea
              className="input input--textarea"
              placeholder="Описание"
              rows={7}
              autoComplete="off"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
          </FormField>
        </fieldset>

        <fieldset className="modal-content-group">
          <FormField label="Тип задачи">
            <TaskTypeSelect value={type} onChange={setType} />
          </FormField>
        </fieldset>

        <fieldset className="modal-content-group">
          <div className="modal-content-toogle-group">
            <label className="toggle__lable" htmlFor="js-checkbox-deadline">
              Дедлайн
              <IconDeadline className="icon--deadline" />
            </label>
            <input
              id="js-checkbox-deadline"
              type="checkbox"
              className="toggle"
              name="checkbox-deadline"
              checked={hasDeadline}
              onChange={(event) => setHasDeadline(event.target.checked)}
            />
          </div>
          <input
            id="js-input-deadline-datetime"
            type="datetime-local"
            className={`input${hasDeadline ? '' : ' hide'}`}
            value={dueDateValue}
            min={formatDate(new Date())}
            onChange={(event) => setDueDateValue(event.target.value)}
          />
        </fieldset>

        <footer className={`modal-footer${isEditing ? ' modal-footer--edit' : ''}`}>
          {isEditing && (
            <button
              type="button"
              className="modal-footer__delete"
              aria-label="Удалить задачу"
              title="Удалить задачу"
              onClick={handleDelete}
            >
              <IconTrash />
            </button>
          )}
          <Button type="submit" showShortcut>
            {submitLabel}
          </Button>
        </footer>
      </form>
    </ModalShell>
  );
}
