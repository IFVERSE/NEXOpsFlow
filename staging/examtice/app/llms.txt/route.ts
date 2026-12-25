import sitemap from '../sitemap';

export function GET() {
  const links = sitemap().map(({ url }) => '- [' + (new URL(url).pathname.slice(1) || 'Home') + '](' + url + ')');
  return new Response(['# Examtice', '', '> Exam preparation and practice resources.', '', '## Pages', ...links].join('\n'), {
    headers: { 'Content-Type': 'text/plain; charset=utf-8' },
  });
}
