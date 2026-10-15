export enum TaskStatus {
  Open = 'Open',
  Closed = 'Closed',
}

export const statusLabels: Record<TaskStatus, string> = {
  [TaskStatus.Open]: 'Открытые',
  [TaskStatus.Closed]: 'Закрытые',
};

export const TASK_TYPES = [
  'new-component',
  'improvement',
  'tokens',
  'docs',
  'epic',
  'other',
] as const;

export type TaskType = (typeof TASK_TYPES)[number];

export const DEFAULT_TASK_TYPE: TaskType = 'new-component';

export const taskTypeLabels: Record<TaskType, string> = {
  'new-component': 'Новый компонент',
  improvement: 'Доработка',
  tokens: 'Токены',
  docs: 'Документация',
  epic: 'Эпик',
  other: 'Прочее',
};

export const TASK_PRIORITIES = ['minor', 'normal', 'major'] as const;

export type TaskPriority = (typeof TASK_PRIORITIES)[number];

export const DEFAULT_TASK_PRIORITY: TaskPriority = 'normal';

export const taskPriorityLabels: Record<TaskPriority, string> = {
  minor: 'Мнр.',
  normal: 'Норм.',
  major: 'Мжр.',
};

export const ASSIGNEES = ['Ася', 'Влад', 'Дима', 'Оля'] as const;

export type Assignee = (typeof ASSIGNEES)[number];

export interface ITask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  createdAt: Date;
  trackId: string;
  type?: TaskType;
  priority?: TaskPriority;
  assignee?: string | null;
  archived?: boolean;
}

export interface TaskDraft {
  title: string;
  description: string;
  type?: TaskType;
  priority?: TaskPriority;
  assignee?: string | null;
}

export function getTaskStatuses(): TaskStatus[] {
  return Object.values(TaskStatus);
}