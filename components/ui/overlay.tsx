'use client';

import { useLayoutEffect, useRef, type ComponentPropsWithoutRef, type RefObject } from 'react';

type OverlayProps = Omit<ComponentPropsWithoutRef<'dialog'>, 'onCancel' | 'onClose' | 'onKeyDownCapture'> & {
  open: boolean;
  onDismiss: () => void;
  initialFocus?: RefObject<HTMLElement | null>;
  adaptive?: boolean;
};

export function Overlay({ open, onDismiss, initialFocus, adaptive = true, className, children, ...props }: OverlayProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const swipe = useRef<{ pointer: number; x: number; y: number; time: number } | undefined>(undefined);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!open || !dialog) return;
    const active = document.activeElement;
    const fallback = active?.closest('li')?.querySelector<HTMLElement>('h3[tabindex]');
    dialog.showModal();
    initialFocus?.current?.focus({ preventScroll: true });
    const viewport = window.visualViewport;
    const resize = () => {
      if (!viewport) return;
      dialog.style.setProperty('--overlay-viewport-height', viewport.height + 'px');
      dialog.style.setProperty('--overlay-keyboard-inset', Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) + 'px');
    };
    resize();
    viewport?.addEventListener('resize', resize);
    viewport?.addEventListener('scroll', resize);
    return () => {
      swipe.current = undefined;
      viewport?.removeEventListener('resize', resize);
      viewport?.removeEventListener('scroll', resize);
      dialog.close();
      const target = active instanceof HTMLElement && active.isConnected ? active : fallback;
      target?.focus({ preventScroll: true });
    };
  }, [open, initialFocus]);

  return <dialog {...props} ref={ref} className={['nexops-overlay', adaptive && 'adaptive-overlay', className].filter(Boolean).join(' ')}
    onKeyDownCapture={(event) => {
      if (event.key === 'Escape' && !event.nativeEvent.isComposing) {
        event.preventDefault();
        onDismiss();
      }
    }}
    onCancel={(event) => { event.preventDefault(); onDismiss(); }}>
    {adaptive && <div className="overlay-grip" aria-hidden="true"
      onPointerDown={(event) => {
        if (event.pointerType !== 'touch' || !event.isPrimary) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        swipe.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, time: event.timeStamp };
      }}
      onPointerUp={(event) => {
        const start = swipe.current;
        swipe.current = undefined;
        if (start?.pointer !== event.pointerId) return;
        const distance = event.clientY - start.y;
        const speed = distance / Math.max(1, event.timeStamp - start.time);
        if (Math.abs(event.clientX - start.x) < distance / 2 && (distance >= 100 || (distance >= 48 && speed >= .5))) onDismiss();
      }}
      onPointerCancel={() => { swipe.current = undefined; }}
      onLostPointerCapture={() => { swipe.current = undefined; }}
    ><span /></div>}
    {children}
  </dialog>;
}
