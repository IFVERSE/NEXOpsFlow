import 'server-only';

import { getToken } from '@vercel/connect';

const CONNECTOR_UID_ENV = 'NEXOPS_ANALYSIS_KEY_CONNECTOR_UID';
const LEGACY_KEY_ENV = 'NEXOPS_ANALYSIS_KEY';

/**
 * Resolve the Vercel-to-Render analysis credential at request time.
 *
 * When a connector UID is configured, Connect is authoritative: a failed
 * Connect request must not silently fall back to an older environment key.
 * Local development can omit the UID and keep using NEXOPS_ANALYSIS_KEY.
 */
export async function getAnalysisServiceKey(): Promise<string | undefined> {
  const connectorUid = process.env[CONNECTOR_UID_ENV]?.trim();
  if (connectorUid) {
    const key = await getToken(connectorUid, { subject: { type: 'app' } });
    return key.trim() || undefined;
  }

  return process.env[LEGACY_KEY_ENV]?.trim() || undefined;
}
