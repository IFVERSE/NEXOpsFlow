import * as React from 'react';

// React 19.3 exposes ViewTransition. The installed type definitions still target 19.2.
const Transition = (React as typeof React & {
  ViewTransition?: React.ComponentType<{ children: React.ReactNode; enter: string; default: string }>;
}).ViewTransition;

export function RouteTransition({ children }: { children: React.ReactNode }) {
  return Transition ? <Transition enter="workspace-reveal" default="none">{children}</Transition> : children;
}
