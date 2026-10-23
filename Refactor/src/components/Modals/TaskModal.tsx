import {
  FormEvent,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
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
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TaskTypeSelect } from '../TaskTypeSelect/TaskTypeSelect';
import { TaskPrioritySelect } from '../TaskPrioritySelect/TaskPrioritySelect';
import { TaskAssigneeSelect } from '../TaskAssigneeSelect/TaskAssigneeSelect';
import { TagInput } from '../TagInput/TagInput';
import { MarkdownEditor } from '../MarkdownEditor/MarkdownEditor';
import { IconTrash } from '../Icons';
import { useModalFocus } from '../../hooks/useModalFocus';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useToast } from '../Toast/ToastContext';
import { useTranslation } from '../../i18n/LangContext';
import {
  clearNewTaskDraft,
  loadNewTaskDraft,
  saveNewTaskDraft,
} from '../../utils/newTaskDraftStorage';
import { normalizeTagList } from '../../utils/tags';

interface TaskModalProps {
  open: boolean;
  task: ITask | null;
  onClose: () => void;
  onSubmit: (draft: TaskDraft) => void;
  onSaveKeepOpen: (draft: TaskDraft) => void;
  saveTaskDraftOnClose: boolean;
  onArchive: (id: string) => void;
  instantOverlay?: boolean;
}

export function TaskModal({
  open,
  task,
  onClose,
  onSubmit,
  onSaveKeepOpen,
  saveTaskDraftOnClose,
  onArchive,
  instantOverlay,
}: TaskModalProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const [editingTask, setEditingTask] = useState<ITask | null>(null);
  const isEditing = editingTask !== null;
  const { hotkeysEnabled } = useHotkeys();

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [type, setType] = useState<TaskType>(DEFAULT_TASK_TYPE);
  const [priority, setPriority] = useState<TaskPriority>(DEFAULT_TASK_PRIORITY);
  const [assignees, setAssignees] = useState<string[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [tagsDraft, setTagsDraft] = useState<string[]>([]);
  const [isTitleInvalid, setIsTitleInvalid] = useState(false);

  const titleInputRef = useRef<HTMLTextAreaElement>(null);
  // Если новую задачу уже создали (кнопкой/Shift+S/Cmd+Shift+S), черновик больше
  // не пишем — чтобы при следующем открытии форма была пустой.
  const wasCreatedRef = useRef(false);

  // «Сохранять задачу при закрытии»: закрытие модалки (крестик/оверлей/драг
  // за шапку) сохраняет редактируемую задачу, а для новой задачи оставляет внесённые
  // данные как черновик (он восстанавливается при повторном открытии).
  const handleClose = useCallback(() => {
    if (saveTaskDraftOnClose) {
      if (isEditing) {
        if (title.trim()) {
          onSubmit({
            title: title.trim(),
            description: description.trim(),
            type,
            priority,
            assignees,
            tags: tagsDraft,
          });
          return;
        }
      } else if (!wasCreatedRef.current) {
        saveNewTaskDraft({
          title, description, type, priority, assignees, tags: tagsDraft,
        });
        // Пустую форму не считаем сохранением черновика — тост только если
        // в нём есть хоть что-то.
        if (title.trim() || description.trim() || tagsDraft.length) {
          showToast(t('toast.draftSaved'));
        }
      }
    }
    onClose();
  }, [
    saveTaskDraftOnClose,
    isEditing,
    title,
    description,
    type,
    priority,
    assignees,
    tagsDraft,
    onSubmit,
    onClose,
    showToast,
    t,
  ]);

  // Escape закрывает модалку без сохранения — даже при включённой настройке
  // «Сохранять задачу при закрытии»: правки отбрасываются, черновик новой
  // задачи чистится. Это «отмена», а не сохранение.
  const handleCloseDiscard = useCallback(() => {
    clearNewTaskDraft();
    onClose();
  }, [onClose]);

  useModalFocus({
    open,
    onClose: handleClose,
    onEscape: handleCloseDiscard,
    firstFieldRef: titleInputRef,
  });

  // Сброс полей выполняется во время рендера, а не в эффекте: MDXEditor
  // читает markdown-проп только при монтировании, и редактор должен
  // смонтироваться уже с очищенным (или новым) описанием задачи.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      setEditingTask(task ?? null);
      wasCreatedRef.current = false;
      // Для новой задачи восстанавливаем сохранённый черновик, если он есть.
      const persistedDraft =
        task ? null : saveTaskDraftOnClose ? loadNewTaskDraft() : null;
      setTitle(persistedDraft?.title ?? task?.title ?? '');
      setDescription(persistedDraft?.description ?? task?.description ?? '');
      setType(persistedDraft?.type ?? task?.type ?? DEFAULT_TASK_TYPE);
      setPriority(persistedDraft?.priority ?? task?.priority ?? DEFAULT_TASK_PRIORITY);
      setAssignees(persistedDraft?.assignees ?? task?.assignees ?? []);
      const initialTags = normalizeTagList(persistedDraft?.tags ?? task?.tags ?? []);
      setTags(initialTags);
      setTagsDraft(initialTags);
      setIsTitleInvalid(false);
    }
  }

  // Первое сохранение без закрытия превращает новую задачу в редактируемую.
  // Для пустого заголовка подхватываем автоматически созданное имя задачи;
  // остальные поля и каретка сохраняются. Синхронизируем до коммита рендера,
  // чтобы быстрый повтор хоткея не сохранял промежуточный пустой заголовок.
  if (open && task && !editingTask) {
    setEditingTask(task);
    setTitle(task.title);
  }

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

  const modalTitle = t(isEditing ? 'taskModal.titleEdit' : 'taskModal.titleNew');
  const submitLabel = t(isEditing ? 'taskModal.submitEdit' : 'taskModal.submitNew');

  const buildDraft = (): TaskDraft | null => {
    const trimmedTitle = title.trim();
    if (isEditing && !trimmedTitle) {
      setIsTitleInvalid(true);
      titleInputRef.current?.focus({ preventScroll: true });
      return null;
    }
    return {
      title: trimmedTitle,
      description: description.trim(),
      type,
      priority,
      assignees,
      tags: tagsDraft,
    };
  };

  const handleSubmit = () => {
    const draft = buildDraft();
    if (!draft) return;
    // Новая задача создана — чистим черновик, чтобы следующая форма была пустой.
    if (!isEditing) {
      wasCreatedRef.current = true;
      clearNewTaskDraft();
    }
    onSubmit(draft);
  };

  const handleSaveKeepOpen = () => {
    const draft = buildDraft();
    if (!draft) return;
    if (!isEditing) {
      wasCreatedRef.current = true;
      clearNewTaskDraft();
    }
    onSaveKeepOpen(draft);
  };

  // Пишем черновик новой задачи по мере ввода; при выключенной настройке чистим его.
  useEffect(() => {
    if (!saveTaskDraftOnClose) {
      clearNewTaskDraft();
      return;
    }
    if (open) {
      if (isEditing || wasCreatedRef.current) return;
      saveNewTaskDraft({
        title, description, type, priority, assignees, tags: tagsDraft,
      });
    }
  }, [
    open,
    saveTaskDraftOnClose,
    isEditing,
    title,
    description,
    type,
    priority,
    assignees,
    tagsDraft,
  ]);

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleArchive = () => {
    if (!editingTask) return;
    onArchive(editingTask.id);
    onClose();
  };

  const handleFormKeyDown = useFormShortcuts(handleSubmit, handleSaveKeepOpen);

  const submitRef = useRef(handleSubmit);
  submitRef.current = handleSubmit;
  const saveKeepOpenRef = useRef(handleSaveKeepOpen);
  saveKeepOpenRef.current = handleSaveKeepOpen;

  useEffect(() => {
    if (!open) return;
    const handleShortcut = (event: globalThis.KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229) return;
      if (!hotkeysEnabled) return;
      const isCommand = event.metaKey || event.ctrlKey;
      if (isCommand && event.shiftKey && event.code === 'KeyS') {
        event.preventDefault();
        event.stopPropagation();
        saveKeepOpenRef.current();
        return;
      }
      if (event.shiftKey && event.code === 'KeyS') {
        event.preventDefault();
        event.stopPropagation();
        submitRef.current();
      }
    };
    document.addEventListener('keydown', handleShortcut, true);
    return () => document.removeEventListener('keydown', handleShortcut, true);
  }, [open, hotkeysEnabled]);

  return (
    <ModalShell
      open={open}
      title={modalTitle}
      onClose={handleClose}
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
            placeholder={t('taskModal.titlePlaceholder')}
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
          {open && (
            <MarkdownEditor
              value={description}
              onChange={setDescription}
              placeholder={t('taskModal.descriptionPlaceholder')}
            />
          )}
        </FormField>

        <div className="task-modal__row">
          <FormField as="div" label={t('taskModal.tags')}>
            {open && (
              <TagInput value={tags} onChange={setTags} onDraftChange={setTagsDraft} />
            )}
          </FormField>
        </div>

        <div className="task-modal__row task-modal__row--type-priority">
          <FormField as="div" label={t('taskModal.type')}>
            <TaskTypeSelect value={type} onChange={setType} />
          </FormField>
          <FormField as="div" label={t('taskModal.priority')}>
            <TaskPrioritySelect value={priority} onChange={setPriority} />
          </FormField>
        </div>

        <div className="task-modal__row task-modal__row--assignee">
          <FormField as="div" label={t('taskModal.assignee')}>
            <TaskAssigneeSelect value={assignees} onChange={setAssignees} />
          </FormField>
        </div>

        <ModalFooter className={isEditing ? 'modal-footer--edit' : undefined}>
          {isEditing && (
            <button
              type="button"
              className="modal-footer__delete"
              aria-label={t('taskModal.archiveAria')}
              title={t('taskModal.archiveAria')}
              onClick={handleArchive}
            >
              <IconTrash className="icon-24" />
            </button>
          )}
          <Button type="submit" showShortcut>
            {submitLabel}
          </Button>
        </ModalFooter>
      </form>
    </ModalShell>
  );
}
