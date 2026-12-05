export enum TaskStatus {
  Open = 'Open',
  Closed = 'Closed',
}

export const TASK_TYPES = [
  'new-component',
  'improvement',
  'tokens',
  'docs',
  'epic',
  'other',
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

// Базовые enum-значения остались только источником миграции: после v3
// задачи хранят тип строкой-именем сущности (см. utils/typeSeed.ts).

export const TASK_PRIORITIES = ['minor', 'normal', 'major'] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const DEFAULT_TASK_PRIORITY: TaskPriority = 'normal';

// Разрезы списка задач: переключаемые виды группировки ленты. Дефолт —
// «по трекам» (текущая лента), альтернативные раскладывают задачи теми же
// колонками по секциям поля разреза. Порядок — порядок чипов в шапке
// (по макету: Треки, Теги, Типы, Исполнители) и порядок цикла Shift+C.
export const TASK_CUTS = ['track', 'tag', 'type', 'assignee'] as const;

export type TaskCut = (typeof TASK_CUTS)[number];

export interface ITask {
  id: string;
  /**
   * Постоянный ключ deep links (`DES-354`) — назначает и сохраняет сервер,
   * на клиенте он только отображается и попадает в адрес (utils/deepLink.ts).
   * Пока нет (новая задача до первого сохранения, офлайн) — URL не строится.
   */
  key?: string;
  title: string;
  description: string;
  status: TaskStatus;
  createdAt: Date;
  trackId: string;
  /** Имя сущности типа (идентичность — без учёта регистра). */
  type?: string;
  priority?: TaskPriority;
  /** Идентификаторы сущностей исполнителей (имена могут совпадать). */
  assignees?: string[];
  tags?: string[];
  archived?: boolean;
}

export interface TaskDraft {
  title: string;
  description: string;
  type?: string;
  priority?: TaskPriority;
  assignees?: string[];
  tags?: string[];
  trackId?: string;
}

export function getTaskStatuses(): TaskStatus[] {
  return Object.values(TaskStatus);
}
