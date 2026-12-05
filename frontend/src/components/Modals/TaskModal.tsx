import {
  FormEvent,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useReducer,
  lazy,
  Suspense,
} from 'react';
import {
  ITask,
  TaskDraft,
} from '../../types/task';
import type { ITrack } from '../../types/track';
import type { IType } from '../../types/type';
import type { IAssignee } from '../../types/assignee';
import { Button } from '../Button/Button';
import { FormField } from '../FormField/FormField';
import { ModalShell } from '../ModalShell/ModalShell';
import { ModalFooter } from '../ModalFooter/ModalFooter';
import { TaskTypeSelect } from '../TaskTypeSelect/TaskTypeSelect';
import { TaskTrackSelect } from '../TaskTrackSelect/TaskTrackSelect';
import { TaskPrioritySelect } from '../TaskPrioritySelect/TaskPrioritySelect';
import { TaskAssigneeSelect } from '../TaskAssigneeSelect/TaskAssigneeSelect';
import { TagInput } from '../TagInput/TagInput';
import { IconTrash } from '../Icons';
import { useFormShortcuts } from '../../hooks/useFormShortcuts';
import { useHotkeys } from '../../hooks/useHotkeys';
import { useToast } from '../Toast/ToastContext';
import { useTranslation } from '../../i18n/LangContext';
import {
  clearBoardDraft,
  loadBoardDraft,
  saveBoardDraft,
} from '../../utils/boardViewStorage';
import { startTaskEditorSession, taskEditorReducer, taskEditorDraft, taskEditorCloseAction } from './taskEditorSession';
import { isTopModal, type ModalCloseReason } from '../ModalShell/modalLayers';

const MarkdownEditor = lazy(() => import('../MarkdownEditor/MarkdownEditor').then((module) => ({ default: module.MarkdownEditor })));

interface TaskModalProps {
  open: boolean;
  /** Доска: черновик новой задачи хранится отдельно на каждую доску. */
  boardId: string;
  task: ITask | null;
  /**
   * Предустановка полей новой задачи (создание из секции разреза:
   * исполнитель/тип/тэг секции). Приоритет над сохранённым черновиком
   * по предустановленным полям — явное намерение пользователя сильнее
   * остаточного состояния формы; остальные поля черновика сохраняются.
   */
  prefill?: Partial<TaskDraft>;
  onClose: () => void;
  onSubmit: (draft: TaskDraft) => void;
  onSaveKeepOpen: (draft: TaskDraft) => void;
  saveTaskDraftOnClose: boolean;
  onArchive: (id: string) => void;
  instantOverlay?: boolean;
  /**
   * Прямой заход по deep link: модалка появляется без анимации входа
   * (оверлей и слайд). Закрытие всегда с штатной анимацией.
   */
  instant?: boolean;
  tracks: ITrack[];
  targetTrackId?: string;
  /** Сущности типов для селекта поля «Тип». */
  types: IType[];
  /** Сущности исполнителей для селекта поля «Исполнитель». */
  assigneeList: IAssignee[];
}

export function TaskModal({
  open,
  boardId,
  task,
  prefill,
  onClose,
  onSubmit,
  onSaveKeepOpen,
  saveTaskDraftOnClose,
  onArchive,
  instantOverlay,
  instant,
  tracks,
  targetTrackId,
  types,
  assigneeList,
}: TaskModalProps) {
  const { t } = useTranslation();
  const { showToast } = useToast();
  const { hotkeysEnabled } = useHotkeys();
  const startSession = () => {
    const persistedDraft = !task && open && saveTaskDraftOnClose ? loadBoardDraft(boardId) : null;
    const persistedTrackId = persistedDraft?.trackId;
    const initialTrackId = task ? undefined
      : (targetTrackId && tracks.some((track) => !track.archived && track.id === targetTrackId) ? targetTrackId : undefined)
        ?? (persistedTrackId && tracks.some((track) => !track.archived && track.id === persistedTrackId) ? persistedTrackId : undefined)
        ?? tracks.find((track) => !track.archived)?.id;
    return startTaskEditorSession(task, persistedDraft, prefill, initialTrackId);
  };

  const [session, dispatch] = useReducer(taskEditorReducer, null, startSession);
  const isEditing = session.mode === 'editing';
  const { title, description, type, priority, assignees, tags: tagsDraft, trackId } = session.draft;
  const titleInputRef = useRef<HTMLTextAreaElement>(null);

  const handleClose = (reason: ModalCloseReason) => {
    switch (taskEditorCloseAction(session, reason, saveTaskDraftOnClose)) {
      case 'discardCreation': clearBoardDraft(boardId); break;
      case 'saveTask': {
        const draft = taskEditorDraft(session);
        if (draft) { onSubmit(draft); return; }
        break;
      }
      case 'persistCreation':
        saveBoardDraft(boardId, session.draft);
        if (title.trim() || description.trim() || tagsDraft.length) showToast(t('toast.draftSaved'), { kind: 'saved' });
        break;
      case 'close': break;
    }
    onClose();
  };

  // Сброс полей выполняется во время рендера, а не в эффекте: MDXEditor
  // читает markdown-проп только при монтировании, и редактор должен
  // смонтироваться уже с очищенным (или новым) описанием задачи.
  const [prevOpen, setPrevOpen] = useState(open);
  if (open !== prevOpen) {
    setPrevOpen(open);
    if (open) {
      dispatch({ type: 'start', session: startSession() });
    }
  }

  // Preserve the mounted editor, pending tags and caret when creation becomes editing.
  if (open && task && session.mode !== 'editing') dispatch({ type: 'receiveCreated', task });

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
    const draft = taskEditorDraft(session);
    if (!draft) {
      dispatch({ type: 'invalidTitle' });
      titleInputRef.current?.focus({ preventScroll: true });
    }
    return draft;
  };

  const handleSubmit = () => {
    const draft = buildDraft();
    if (!draft) return;
    // Новая задача создана — чистим черновик, чтобы следующая форма была пустой.
    if (!isEditing) {
      dispatch({ type: 'created' });
      clearBoardDraft(boardId);
    }
    onSubmit(draft);
  };

  const handleSaveKeepOpen = () => {
    const draft = buildDraft();
    if (!draft) return;
    if (!isEditing) {
      dispatch({ type: 'created' });
      clearBoardDraft(boardId);
    }
    onSaveKeepOpen(draft);
  };

  // Пишем черновик новой задачи по мере ввода; при выключенной настройке чистим его.
  useEffect(() => {
    if (!saveTaskDraftOnClose) {
      clearBoardDraft(boardId);
      return;
    }
    if (open) {
      if (session.mode !== 'creating') return;
      saveBoardDraft(boardId, {
        title, description, type, priority, assignees, tags: tagsDraft, trackId,
      });
    }
  }, [
    open,
    saveTaskDraftOnClose,
    session.mode,
    title,
    description,
    type,
    priority,
    assignees,
    tagsDraft,
    trackId,
  ]);

  const handleFormSubmit = (event: FormEvent) => {
    event.preventDefault();
    handleSubmit();
  };

  const handleArchive = () => {
    if (session.mode !== 'editing') return;
    onArchive(session.taskId);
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
      if (!hotkeysEnabled || !isTopModal(titleInputRef.current?.closest<HTMLElement>('[data-modal-layer]') ?? null)) return;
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
      firstFieldRef={titleInputRef}
      divider
      instantOverlay={instantOverlay}
      instant={instant}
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
            className={`input input--textarea input--title${session.titleInvalid ? ' input--error' : ''}`}
            placeholder={t('taskModal.titlePlaceholder')}
            required={isEditing}
            autoComplete="off"
            rows={1}
            value={title}
            onChange={(event) => {
              dispatch({ type: 'change', patch: { title: event.target.value } });
            }}
            onInput={autoResizeTitle}
          />
        </FormField>

        <FormField as="div">
          {open && (
            <Suspense fallback={<div aria-busy="true" />}>
              <MarkdownEditor
                value={description}
                onChange={(description) => dispatch({ type: 'change', patch: { description } })}
                placeholder={t('taskModal.descriptionPlaceholder')}
              />
            </Suspense>
          )}
        </FormField>

        <div className="task-modal__row">
          <FormField as="div" label={t('taskModal.tags')}>
            {open && (
              <TagInput
                value={session.committedTags}
                onChange={(tags) => dispatch({ type: 'commitTags', tags })}
                onDraftChange={(tags) => dispatch({ type: 'change', patch: { tags } })}
              />
            )}
          </FormField>
        </div>

        <div className="task-modal__row task-modal__row--track-type">
          {/* Линии в опциях не отдаются: задачу в сепаратор не дают.
              Текущий трек задачи всегда остаётся в списке, даже линия. */}
          {tracks.some((track) => (!track.archived && !track.separator) || track.id === trackId) && (
            <FormField as="div" label={t('taskModal.track')}>
              <TaskTrackSelect
                value={trackId}
                tracks={tracks.filter((track) => (!track.archived && !track.separator) || track.id === trackId)}
                onChange={(trackId) => dispatch({ type: 'change', patch: { trackId } })}
              />
            </FormField>
          )}
          <FormField as="div" label={t('taskModal.type')}>
            {/* Линии в опциях не отдаются: значением задачи сепаратор не
                бывает; текущее значение всегда остаётся в списке. */}
            <TaskTypeSelect
              types={types.filter((item) => (!item.archived && !item.separator) || item.name === type)}
              value={type}
              onChange={(type) => dispatch({ type: 'change', patch: { type } })}
            />
          </FormField>
        </div>

        <div className="task-modal__row task-modal__row--priority-assignee">
          <FormField as="div" label={t('taskModal.priority')}>
            <TaskPrioritySelect value={priority} onChange={(priority) => dispatch({ type: 'change', patch: { priority } })} />
          </FormField>
          <FormField as="div" label={t('taskModal.assignee')}>
            {/* Линии в опциях не отдаются: исполнителем сепаратор не
                бывает; текущие значения всегда остаются в списке. */}
            <TaskAssigneeSelect
              assignees={assigneeList.filter((item) => (!item.archived && !item.separator) ||
                assignees.includes(item.id))}
              value={assignees}
              onChange={(assignees) => dispatch({ type: 'change', patch: { assignees } })}
            />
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
