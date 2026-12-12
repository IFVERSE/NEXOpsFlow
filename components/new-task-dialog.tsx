'use client';

import { useEffect, useState } from 'react';
import { navigate } from '@/lib/route';
import { useStore } from '@/lib/store';
import { workspaces } from '@/lib/workspace-data';

function inSevenDays() {
  const date = new Date();
  date.setDate(date.getDate() + 7);
  return date.toISOString().slice(0, 10);
}

export function NewTaskDialog({ open, onClose, defaultWorkspace }: { open: boolean; onClose: () => void; defaultWorkspace: number }) {
  const { saveTask, notify } = useStore();
  const [title, setTitle] = useState('');
  const [workspace, setWorkspace] = useState(defaultWorkspace);
  const [due, setDue] = useState(inSevenDays());
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (!open) return;
    setTitle('');
    setWorkspace(defaultWorkspace);
    setDue(inSevenDays());
    setDescription('');
    setError('');
  }, [open, defaultWorkspace]);

  function create() {
    const name = title.trim();
    if (!name) {
      setError('Give the task a short name, for example "Write 5 blog briefs".');
      return;
    }
    const id = crypto.randomUUID();
    saveTask({ id, title: name, workspace, due, description: description.trim(), status: 'To do' });
    onClose();
    notify('Task created. The next step is shown at the top of the page.');
    navigate('task/' + id);
  }

  return (
    <md-dialog open={open} onclosed={onClose} aria-label="Create a task">
      <div slot="headline">Create a task</div>
      <form slot="content" id="new-task-form" className="dialog-form" onSubmit={(event) => { event.preventDefault(); create(); }}>
        <p className="md-typescale-body-medium dialog-hint">Start with a name. Everything else is pre-filled and can be changed later.</p>
        <md-outlined-text-field
          label="Task name"
          required
          maxlength={150}
          value={title}
          error={!!error}
          error-text={error}
          oninput={(event: Event) => {
            setTitle((event.target as HTMLInputElement).value);
            if (error) setError('');
          }}
        />
        <md-outlined-select label="Workspace" value={String(workspace)} onchange={(event: Event) => setWorkspace(Number((event.target as HTMLSelectElement).value))}>
          {workspaces.map((item, index) => (
            <md-select-option key={item.key} value={String(index)} selected={index === workspace}>
              <div slot="headline">{item.name}</div>
            </md-select-option>
          ))}
        </md-outlined-select>
        <md-outlined-text-field label="Due date" type="date" value={due} supporting-text="Defaults to one week from today" oninput={(event: Event) => setDue((event.target as HTMLInputElement).value)} />
        <md-outlined-text-field label="Description (optional)" type="textarea" rows={3} value={description} oninput={(event: Event) => setDescription((event.target as HTMLInputElement).value)} />
      </form>
      <div slot="actions">
        <md-text-button onclick={onClose}>Cancel</md-text-button>
        <md-filled-button onclick={create}>Create task</md-filled-button>
      </div>
    </md-dialog>
  );
}
