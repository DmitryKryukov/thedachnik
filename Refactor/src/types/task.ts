export enum TaskStatus {
  Open = 'Open',
  Closed = 'Closed',
}

export const statusLabels: Record<TaskStatus, string> = {
  [TaskStatus.Open]: 'Открытые',
  [TaskStatus.Closed]: 'Закрытые',
};

export interface ITask {
  id: string;
  title: string;
  description: string;
  status: TaskStatus;
  createdAt: Date;
  dueDate?: Date;
}

export interface TaskDraft {
  title: string;
  description: string;
  dueDate?: Date;
}

export type TaskFilter = {
  searchValue: string;
  status: TaskStatus | '';
};

export const ALL_STATUSES = '' as const;

export function getTaskStatuses(): TaskStatus[] {
  return Object.values(TaskStatus);
}