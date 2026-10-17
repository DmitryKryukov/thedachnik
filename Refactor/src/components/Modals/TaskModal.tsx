import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  DEFAULT_TASK_PRIORITY,
  DEFAULT_TASK_TYPE,
  ITask,
  TaskDraft,
  TaskPriority,
  TaskType,
} from '../../types/task';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { TaskTypeSelect } from '../TaskTypeSelect/TaskTypeSelect';
import { TaskPrioritySelect } from '../TaskPrioritySelect/TaskPrioritySelect';
import { TaskAssigneeSelect } from '../TaskAssigneeSelect/TaskAssigneeSelect';
import { MarkdownEditor } from '../MarkdownEditor/MarkdownEditor';
import { IconTrash } from '../Icons';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';

interface TaskModalProps {
  open: boolean;
  task: ITask | null;
  onClose: () => void;
  onSubmit: (draft: TaskDraft) => void;
  onArchive: (id: string) => void;
  instantOverlay?: boolean;
}

export function TaskModal({ open, task, onClose, onSubmit, onArchive, instantOverlay }: TaskModalProps) {
  const [editingTask, setEditingTask] = useState<ITask | null>(null);
  const isEditing = editingTask !== null;

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<TaskType>(DEFAULT_TASK_TYPE);
  const [priority, setPriority] = useState<TaskPriority>(DEFAULT_TASK_PRIORITY);
  const [assignee, setAssignee] = useState<string | null>(null);
  const [isTitleInvalid, setIsTitleInvalid] = useState(false);

  const prevOpenRef = useRef(false);
  const titleInputRef = useRef<HTMLTextAreaElement>(null);

  useModalFocus({ open, onClose, firstFieldRef: titleInputRef });

  useEffect(() => {
    if (open && !prevOpenRef.current) {
      setEditingTask(task ?? null);
      setTitle(task?.title ?? '');
      setDescription(task?.description ?? '');
      setType(task?.type ?? DEFAULT_TASK_TYPE);
      setPriority(task?.priority ?? DEFAULT_TASK_PRIORITY);
      setAssignee(task?.assignee ?? null);
      setIsTitleInvalid(false);
    }
    prevOpenRef.current = open;
  }, [open, task]);

  const autoResizeTitle = () => {
    const el = titleInputRef.current;
    if (!el) return;
    const styles = getComputedStyle(el);
    const lineHeight = parseFloat(styles.lineHeight);
    const base =
      parseFloat(styles.paddingTop) + parseFloat(styles.paddingBottom);
    const minHeight = base + lineHeight;
    const maxHeight = base + lineHeight * 4;
    el.style.height = 'auto';
    const height = Math.max(el.scrollHeight, minHeight);
    el.style.height = `${Math.min(height, maxHeight)}px`;
  };

  useLayoutEffect(() => {
    if (open) autoResizeTitle();
  }, [open, title]);

  const modalTitle = isEditing ? 'Редактировать задачу' : 'Новая задача';
  const submitLabel = isEditing ? 'Сохранить задачу' : 'Создать задачу';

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
      priority,
      assignee,
    });
  };

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleArchive = () => {
    if (!editingTask) return;
    onArchive(editingTask.id);
    onClose();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit);

  const submitRef = useRef(handleSubmit);
  submitRef.current = handleSubmit;

  useEffect(() => {
    if (!open) return;
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if (event.shiftKey && event.key === 'Enter') {
        event.preventDefault();
        event.stopPropagation();
        submitRef.current();
      }
    };
    document.addEventListener('keydown', handleShortcut, true);
    return () => document.removeEventListener('keydown', handleShortcut, true);
  }, [open]);

  return (
    <ModalShell
      open={open}
      title={modalTitle}
      onClose={onClose}
      divider
      instantOverlay={instantOverlay}
    >
      <form
        className="modal-content task-modal"
        autoComplete="off"
        onSubmit={handleFormSubmit}
        onKeyDown={handleFormKeyDown}
      >
        <FormField>
          <textarea
            ref={titleInputRef}
            className={`input input--textarea input--title${isTitleInvalid ? ' input--error' : ''}`}
            placeholder="Название задачи"
            required={isEditing}
            autoComplete="off"
            rows={1}
            value={title}
            onChange={(event) => {
              setTitle(event.target.value);
              if (event.target.value.trim()) setIsTitleInvalid(false);
            }}
            onInput={autoResizeTitle}
          />
        </FormField>

        <FormField as="div">
          <MarkdownEditor
            value={description}
            onChange={setDescription}
            placeholder="Описание задачи"
            rows={7}
          />
        </FormField>

        <div className="task-modal__row">
          <FormField as="div" label="Тип задачи">
            <TaskTypeSelect value={type} onChange={setType} />
          </FormField>
          <FormField as="div" label="Приоритет">
            <TaskPrioritySelect value={priority} onChange={setPriority} />
          </FormField>
        </div>

        <div className="task-modal__row task-modal__row--assignee">
          <FormField as="div" label="Исполнитель">
            <TaskAssigneeSelect value={assignee} onChange={setAssignee} />
          </FormField>
        </div>

        <footer className={`modal-footer${isEditing ? ' modal-footer--edit' : ''}`}>
          {isEditing && (
            <button
              type="button"
              className="modal-footer__delete"
              aria-label="Архивировать задачу"
              title="Архивировать задачу"
              onClick={handleArchive}
            >
              <IconTrash className="icon-24" />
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
