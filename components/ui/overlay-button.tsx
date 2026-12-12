'use client';

import { useId, useRef, useState, type ReactNode } from 'react';
import { Overlay } from './overlay';

export function OverlayButton({ title, children, closeOnLink = false }: {
  title: string; children: ReactNode; closeOnLink?: boolean;
}) {
  const id = useId();
  const [open, setOpen] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const dismiss = () => setOpen(false);
  return <>
    <button type="button" className="btn btn-outline" aria-haspopup="dialog" aria-expanded={open}
      aria-controls={id} onClick={() => setOpen(true)}>{title}</button>
    <Overlay id={id} open={open} onDismiss={dismiss} initialFocus={heading} aria-labelledby={id + '-title'} className="workspace-overlay">
      <header className="overlay-heading">
        <h2 id={id + '-title'} ref={heading} tabIndex={-1}>{title}</h2>
        <button type="button" className="btn btn-outline" onClick={dismiss}>Close</button>
      </header>
      <div onClick={(event) => {
        if (closeOnLink && event.target instanceof Element && event.target.closest('a')) dismiss();
      }}>{children}</div>
    </Overlay>
  </>;
}
