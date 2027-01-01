'use client';

import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import type { KeyboardEvent as ReactKeyboardEvent } from 'react';

export type Command = { group: string; icon: string; label: string; hint: string; run: () => void };

const MAX_VISIBLE_RESULTS = 8;

export function CommandPalette({ open, commands, onClose }: { open: boolean; commands: Command[]; onClose: () => void }) {
  const field = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState(0);
  const deferredQuery = useDeferredValue(query);

  // Build the searchable text once per command-list change, not on every keypress.
  const indexedCommands = useMemo(() => commands.map((command) => ({
    command,
    searchText: `${command.group} ${command.label} ${command.hint}`.toLowerCase(),
  })), [commands]);

  // Keep the DOM small while preserving the existing ordering and substring search.
  // Users can refine the query to reach less common matches.
  const results = useMemo(() => {
    const term = deferredQuery.trim().toLowerCase();
    const matches: Command[] = [];
    for (const item of indexedCommands) {
      if (!term || item.searchText.includes(term)) matches.push(item.command);
      if (matches.length === MAX_VISIBLE_RESULTS) break;
    }
    return matches;
  }, [indexedCommands, deferredQuery]);

  useEffect(() => {
    if (open) {
      setQuery('');
      setSelection(0);
    }
  }, [open]);

  useEffect(() => {
    document.getElementById('command-' + selection)?.scrollIntoView({ block: 'nearest' });
  }, [selection]);

  function choose(command: Command | undefined) {
    if (!command) return;
    onClose();
    command.run();
  }

  function handleKey(event: ReactKeyboardEvent<HTMLInputElement>) {
    if (!results.length) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      setSelection((current) => (current + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length);
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      choose(results[selection]);
    }
  }

  return (
    <md-dialog open={open} onclosed={onClose} onopened={() => field.current?.focus()} aria-label="Search" className="palette">
      <div slot="content" className="palette-content">
        {open && (<>
        <label className="palette-search">
          <md-icon aria-hidden="true">search</md-icon>
          <input
            ref={field}
            type="search"
            aria-label="Search tasks, workspaces, tools and actions"
            placeholder="Search tasks, workspaces, tools and actions"
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              setSelection(0);
            }}
            onKeyDown={handleKey}
          />
        </label>
        <div className="palette-results" role="listbox" aria-label="Search results">
          {results.length ? (
            results.map((command, index) => (
              <div key={command.group + command.label + index}>
                {command.group !== results[index - 1]?.group && <p className="palette-group md-typescale-label-large">{command.group}</p>}
                <button
                  type="button"
                  role="option"
                  aria-selected={index === selection}
                  id={'command-' + index}
                  className={'palette-item' + (index === selection ? ' is-selected' : '')}
                  onMouseEnter={() => setSelection(index)}
                  onClick={() => choose(command)}
                >
                  <md-icon aria-hidden="true">{command.icon}</md-icon>
                  <span className="md-typescale-body-large">{command.label}</span>
                  <span className="md-typescale-label-medium palette-hint">{command.hint}</span>
                </button>
              </div>
            ))
          ) : (
            <p className="palette-empty md-typescale-body-medium">Nothing matches &ldquo;{query}&rdquo;. Try a page name such as Tasks or Deliverables.</p>
          )}
        </div>
        {indexedCommands.length > MAX_VISIBLE_RESULTS && results.length === MAX_VISIBLE_RESULTS && (
          <p className="palette-footer md-typescale-label-medium">Showing the first {MAX_VISIBLE_RESULTS} matches. Type more to narrow results.</p>
        )}
        <p className="palette-footer md-typescale-label-medium">Up and down to move · Enter to open · Esc to close</p>
        </>)}
      </div>
    </md-dialog>
  );
}
