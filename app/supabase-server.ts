export function sameOrigin(request: Request) {
  const origin = request.headers.get('origin');
  const site = request.headers.get('sec-fetch-site');
  if (!origin || (site && site !== 'same-origin')) return null;
  try {
    const url = new URL(origin);
    if (url.origin === origin && ['http:', 'https:'].includes(url.protocol) &&
        url.host === request.headers.get('host')) return origin;
  } catch {
    return null;
  }
  return null;
}
