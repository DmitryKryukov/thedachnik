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

export interface ITask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  createdAt: Date;
  dueDate?: Date;
  trackId: string;
  type?: TaskType;
  archived?: boolean;
}

export interface TaskDraft {
  title: string;
  description: string;
  dueDate?: Date;
  type?: TaskType;
}

export function getTaskStatuses(): TaskStatus[] {
  return Object.values(TaskStatus);
}