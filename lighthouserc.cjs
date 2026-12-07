const origin = new URL(process.env.SEO_STAGING_ORIGIN ?? 'https://www.examtice.com').origin;

module.exports = {
  ci: {
    collect: { url: ['/', '/exams', '/practice'].map((path) => origin + path), numberOfRuns: 3 },
    assert: {
      assertions: {
        'largest-contentful-paint': ['error', { maxNumericValue: 2500, aggregationMethod: 'median' }],
        'cumulative-layout-shift': ['error', { maxNumericValue: 0.1, aggregationMethod: 'median' }],
      },
    },
    upload: { target: 'filesystem', outputDir: '.lighthouseci/reports' },
  },
};
