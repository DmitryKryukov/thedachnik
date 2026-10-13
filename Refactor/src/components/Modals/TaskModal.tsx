import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { ITask, TaskDraft } from '../../types/task';
import { formatDate, parseFormattedDateTime } from '../../utils/date';
import { useIsDesktop } from '../../hooks/useIsDesktop';
import { Button } from '../Button/Button';
import { IconCross, IconDeadline } from '../Icons';

interface TaskModalProps {
  open: boolean;
  task: ITask | null;
  onClose: () => void;
  onSubmit: (draft: TaskDraft) => void;
}

export function TaskModal({ open, task, onClose, onSubmit }: TaskModalProps) {
  const isEditing = task !== null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [hasDeadline, setHasDeadline] = useState(false);
  const [dueDateValue, setDueDateValue] = useState('');
  const [isTitleInvalid, setIsTitleInvalid] = useState(false);

  const prevOpenRef = useRef(false);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const wrapperRef = useRef<HTMLDivElement>(null);
  const previousFocusRef = useRef<HTMLElement | null>(null);
  const isDesktop = useIsDesktop();

  const modalTitle = isEditing ? 'Редактировать задачу' : 'Новая задача';
  const submitLabel = isEditing ? 'Сохранить задачу' : 'Добавить задачу';

  useEffect(() => {
    if (wrapperRef.current) {
      wrapperRef.current.inert = !open;
    }
  }, [open]);

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setTitle(task?.title ?? '');
      setDescription(task?.description ?? '');
      setHasDeadline(Boolean(task?.dueDate));
      setDueDateValue(task?.dueDate ? formatDate(task.dueDate) : '');
      setIsTitleInvalid(false);
    }
    prevOpenRef.current = open;
  }, [open, task]);

  useEffect(() => {
    if (open) {
      previousFocusRef.current = document.activeElement as HTMLElement;
    } else if (previousFocusRef.current) {
      previousFocusRef.current.focus?.();
      previousFocusRef.current = null;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const focusTimer = requestAnimationFrame(() => {
      titleInputRef.current?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(focusTimer);
  }, [open, isDesktop]);

  useEffect(() => {
    if (!open) return;
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        onClose();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [open, onClose]);

  const handleSubmit = () => {
    if (!title.trim()) {
      setIsTitleInvalid(true);
      titleInputRef.current?.focus({ preventScroll: true });
      return;
    }

    onSubmit({
      title: title.trim(),
      description: description.trim(),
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

  const handleFormKeyDown = (event: KeyboardEvent<HTMLFormElement>) => {
    if (event.key === 'Enter' && !event.shiftKey) {
      event.preventDefault();
      return;
    }
    if (event.shiftKey && event.key === 'Enter') {
      event.preventDefault();
      handleSubmit();
    }
  };

  return (
    <div
      ref={wrapperRef}
      className={`modal-wrapper${open ? ' modal-wrapper--open' : ''}`}
      role="dialog"
      aria-modal="true"
      aria-label={modalTitle}
      aria-hidden={!open}
    >
      <div className="modal-wrapper__overlay" onClick={onClose} />
      <div className="modal">
        <header className="modal-header">
          <h2 className="modal__title">{modalTitle}</h2>
          <button
            type="button"
            className="modal__close"
            aria-label="Закрыть"
            onClick={onClose}
          >
            <IconCross />
          </button>
        </header>

        <form
          className="modal-content"
          onSubmit={handleFormSubmit}
          onKeyDown={handleFormKeyDown}
        >
          <fieldset className="modal-content-group">
            <div className="field-fade">
              <input
                ref={titleInputRef}
                className={`input${isTitleInvalid ? ' input--error' : ''}`}
                placeholder="Название"
                required
                autoComplete="off"
                value={title}
                onChange={(event) => {
                  setTitle(event.target.value);
                  if (event.target.value.trim()) setIsTitleInvalid(false);
                }}
              />
            </div>
            <textarea
              className="input input--textarea"
              placeholder="Описание"
              rows={7}
              autoComplete="off"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
            />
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

          <footer className="modal-footer">
            <Button type="submit" showShortcut>
              {submitLabel}
            </Button>
          </footer>
        </form>
      </div>
    </div>
  );
}