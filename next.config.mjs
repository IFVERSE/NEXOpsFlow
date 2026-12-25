import { PHASE_DEVELOPMENT_SERVER } from 'next/constants.js';

export default function config(phase) {
  return {
    ...(phase === PHASE_DEVELOPMENT_SERVER
      ? { pageExtensions: ['dev.tsx', 'tsx', 'ts', 'jsx', 'js'] }
      : {}),
    outputFileTracingIncludes: {
      '/api/seo-report/pdf': ['./reports/Examtice SEO Ranking & Growth Report.pdf'],
    },
  };
}
