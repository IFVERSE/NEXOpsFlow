'use client';

import Link, { useLinkStatus } from 'next/link';
import { useEffect, useState, type ComponentProps } from 'react';
import { browserConnection, canPrefetch } from '@/lib/prefetch';

type Props = Omit<ComponentProps<typeof Link>, 'href' | 'prefetch'> & {
  href: string;
  strategy?: 'viewport' | 'intent' | 'off';
};

function LinkProgress() {
  const { pending } = useLinkStatus();
  return <span className="route-progress" role="status">{pending ? 'Opening page…' : ''}</span>;
}

export function NavigationLink({
  href, strategy = 'off', children, onFocus, onMouseEnter, onTouchStart, ...props
}: Props) {
  const [enabled, setEnabled] = useState(false);
  const [intent, setIntent] = useState(false);
  useEffect(() => {
    if (strategy === 'off') return;
    const connection = browserConnection();
    const synchronize = () => setEnabled(canPrefetch(href, connection));
    synchronize();
    connection?.addEventListener('change', synchronize);
    return () => connection?.removeEventListener('change', synchronize);
  }, [href, strategy]);
  const warm = () => {
    if (strategy === 'intent' && canPrefetch(href, browserConnection())) setIntent(true);
  };
  return <Link {...props} href={href}
    prefetch={enabled && canPrefetch(href) && (strategy === 'viewport' || intent) ? null : false}
    onFocus={(event) => { onFocus?.(event); warm(); }}
    onMouseEnter={(event) => { onMouseEnter?.(event); warm(); }}
    onTouchStart={(event) => { onTouchStart?.(event); warm(); }}>
    {children}<LinkProgress />
  </Link>;
}
