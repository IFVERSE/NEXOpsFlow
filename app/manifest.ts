import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'NEXOpsFlow', short_name: 'NEXOpsFlow',
    description: 'Operations dashboard', start_url: '/', display: 'standalone',
    theme_color: '#080e24', background_color: '#050816',
    icons: [{ src: '/assets/logo.svg', type: 'image/svg+xml', sizes: 'any' }],
  };
}
