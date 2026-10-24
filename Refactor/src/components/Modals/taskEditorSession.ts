import { DEFAULT_TASK_PRIORITY, type ITask, type TaskDraft, type TaskType } from '../../types/task';
import { normalizeTagList } from '../../utils/tags';
import type { ModalCloseReason } from '../ModalShell/modalLayers';

type DraftFields = Omit<Required<TaskDraft>, 'type'> & { type?: TaskType };
interface SessionFields {
  draft: DraftFields;
  committedTags: string[];
  titleInvalid: boolean;
}
export type TaskEditorSession = SessionFields & (
  | { mode: 'creating' }
  | { mode: 'awaitingCreatedTask' }
  | { mode: 'editing'; taskId: string }
);
export type TaskEditorAction =
  | { type: 'start'; session: TaskEditorSession }
  | { type: 'change'; patch: Partial<DraftFields> }
  | { type: 'commitTags'; tags: string[] }
  | { type: 'invalidTitle' }
  | { type: 'created' }
  | { type: 'receiveCreated'; task: ITask };

export function startTaskEditorSession(task: ITask | null, persisted: TaskDraft | null = null, prefill?: Partial<TaskDraft>, initialTrackId?: string): TaskEditorSession {
  const base = task ?? persisted;
  const tags = normalizeTagList(prefill?.tags ?? base?.tags ?? []);
  return {
    ...(task ? { mode: 'editing' as const, taskId: task.id } : { mode: 'creating' as const }),
    draft: {
      title: base?.title ?? '', description: base?.description ?? '',
      type: prefill?.type ?? base?.type,
      priority: base?.priority ?? DEFAULT_TASK_PRIORITY,
      assignees: prefill?.assignees ?? base?.assignees ?? [], tags,
      trackId: task ? task.trackId : prefill?.trackId ?? initialTrackId ?? '',
    },
    committedTags: tags, titleInvalid: false,
  };
}

export function taskEditorReducer(state: TaskEditorSession, action: TaskEditorAction): TaskEditorSession {
  switch (action.type) {
    case 'start': return action.session;
    case 'change': return { ...state, draft: { ...state.draft, ...action.patch }, titleInvalid: action.patch.title === undefined ? state.titleInvalid : false };
    case 'commitTags': return { ...state, committedTags: action.tags };
    case 'invalidTitle': return { ...state, titleInvalid: true };
    case 'created': return state.mode === 'creating' ? { ...state, mode: 'awaitingCreatedTask' } : state;
    case 'receiveCreated': return state.mode === 'editing' ? state : {
      ...state, mode: 'editing', taskId: action.task.id,
      draft: { ...state.draft, title: action.task.title },
    };
  }
}

export function taskEditorDraft(session: TaskEditorSession): TaskDraft | null {
  const title = session.draft.title.trim();
  if (session.mode === 'editing' && !title) return null;
  return { ...session.draft, title, description: session.draft.description.trim() };
}

/** Closing an existing task never owns or deletes the independent creation draft. */
export function taskEditorCloseAction(session: TaskEditorSession, reason: ModalCloseReason, saveOnClose: boolean): 'discardCreation' | 'saveTask' | 'persistCreation' | 'close' {
  if (reason === 'escape') return session.mode === 'creating' ? 'discardCreation' : 'close';
  if (!saveOnClose) return 'close';
  if (session.mode === 'creating') return 'persistCreation';
  return session.mode === 'editing' && session.draft.title.trim() ? 'saveTask' : 'close';
}
