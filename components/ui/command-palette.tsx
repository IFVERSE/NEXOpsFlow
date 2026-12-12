'use client';

import { useState, type ReactNode, type RefObject } from 'react';

type Command<Target> = { icon: ReactNode; label: string; target: Target; isRoute?: boolean };

export function CommandPalette<Target extends string>({
  commands, input, icon, onSelect, onDismiss,
}: {
  commands: Command<Target>[]; input: RefObject<HTMLInputElement | null>; icon: ReactNode;
  onSelect: (target: Target) => void; onDismiss: () => void;
}) {
  const [query, setQuery] = useState('');
  const [selection, setSelection] = useState(0);
  const normalized = query.trim().toLowerCase();
  const results = commands.filter(({ label }) => label.toLowerCase().includes(normalized));

  return <>
    <div className="command-input">{icon}<input ref={input} type="search" aria-label="Search commands" placeholder="Type a command or search…" value={query}
      role="combobox" aria-expanded="true" aria-controls="command-results" aria-autocomplete="list"
      aria-activedescendant={results[selection] ? 'command-' + selection : undefined}
      onChange={(event) => { setQuery(event.target.value); setSelection(0); }}
      onKeyDown={(event) => {
        if (!results.length || event.nativeEvent.isComposing) return;
        if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
          event.preventDefault();
          const next = (selection + (event.key === 'ArrowDown' ? 1 : -1) + results.length) % results.length;
          setSelection(next);
          document.getElementById('command-' + next)?.scrollIntoView({ block: 'nearest' });
        }
        if (event.key === 'Enter' && results[selection]) onSelect(results[selection].target);
      }} /><button className="command-escape" onClick={onDismiss}>Esc</button></div>
    <div className="command-results" id="command-results" role="listbox" aria-label="Commands">
      {results.map(({ icon, label, target, isRoute }, index) => <button key={target} type="button" role="option"
        tabIndex={-1} aria-selected={index === selection} id={'command-' + index} className={index === selection ? 'command-selected' : undefined}
        onClick={() => onSelect(target)}>{icon}{label}<small>{isRoute ? 'Go to' : 'Open'}</small></button>)}
    </div>
    {!results.length && <p className="command-empty key-muted" role="status">No commands match your search.</p>}
    <p className="command-footer">↑↓ Navigate · Enter Open · Esc Close <kbd>Ctrl + K</kbd></p>
  </>;
}
