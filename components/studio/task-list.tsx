import { dateLabel, isOverdue } from '@/components/studio/lib/store';
import type { Task } from '@/components/studio/lib/store';
import { workspaces } from '@/components/studio/lib/workspace-data';
import { StatusBadge } from './ui';

export function TaskRow({ task }: { task: Task }) {
  const overdue = isOverdue(task);
  return (
    <li>
      <a className="task-row" href={'#task/' + task.id}>
        <md-ripple />
        <md-focus-ring />
        <span className="task-row-main">
          <span className="md-typescale-title-medium">{task.title}</span>
          <span className="md-typescale-body-small task-row-meta">
            {workspaces[task.workspace]?.short} · {task.completed ? 'Approved ' + dateLabel(task.completed) : task.due ? 'Due ' + dateLabel(task.due) : 'No due date'}
          </span>
        </span>
        <StatusBadge status={task.status} overdue={overdue} />
        <md-icon aria-hidden="true" className="task-row-chevron">chevron_right</md-icon>
      </a>
    </li>
  );
}

export function TaskList({ tasks, label }: { tasks: Task[]; label: string }) {
  return (
    <ul className="task-list" aria-label={label}>
      {tasks.map((task) => (
        <TaskRow key={task.id} task={task} />
      ))}
    </ul>
  );
}
