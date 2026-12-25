import type { MetadataRoute } from 'next';

export default function manifest(): MetadataRoute.Manifest {
  return { name: 'Examtice', short_name: 'Examtice', start_url: '/', display: 'standalone' };
}
