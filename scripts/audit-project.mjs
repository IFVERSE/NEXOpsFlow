import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const paths = [...new Set(execFileSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' }).split('\0'))];
const candidates = paths.filter((path) => path &&
  !path.startsWith('.agents/') && !path.startsWith('.vscode/') &&
  /\.(?:[cm]?[jt]s|[jt]sx|py|sql|json|md|example)$/.test(path));
let flagged = false;
let reviewed = 0;
for (const path of candidates) {
  let content;
  try { content = readFileSync(path, 'utf8'); } catch (error) {
    if (error.code === 'ENOENT') continue;
    throw error;
  }
  if (/(?:sb_secret_|ghp_|github_pat_)[A-Za-z0-9_-]{15,}|-----BEGIN (?:[A-Z]+ )?PRIVATE KEY-----/.test(content)) {
    console.error('Potential credential in ' + path);
    flagged = true;
  } else if (/\bservice_role\b|(?:SUPABASE_SECRET|SERVICE_ROLE)_KEY/.test(content)) {
    console.log('Privilege marker for review: ' + path);
    reviewed++;
  }
  if (/NEXT_PUBLIC_[A-Z0-9_]*(?:SECRET|PRIVATE|SERVICE_ROLE)/.test(content)) {
    console.error('Public environment variable has a privileged-looking name: ' + path);
    flagged = true;
  }
}
console.log(`Scanned ${candidates.length} candidate files. ${reviewed} privilege-marker files.`);
if (flagged) process.exitCode = 1;
