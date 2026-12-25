const publicRoutes = new Set(['/', '/tasks', '/deliverables', '/performance', '/knowledge']);

export type ConnectionHint = { saveData?: boolean; effectiveType?: string };

export function canPrefetch(href: string, connection?: ConnectionHint): boolean {
  // Exact paths keep workspace, organization, request and filter data out of speculative requests.
  return publicRoutes.has(href) && !connection?.saveData &&
    connection?.effectiveType !== '2g' && connection?.effectiveType !== 'slow-2g';
}

export function browserConnection() {
  return (navigator as Navigator & { connection?: ConnectionHint & EventTarget }).connection;
}
