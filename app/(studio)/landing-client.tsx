'use client';

import { lazy, Suspense } from 'react';
import type { ReactNode } from 'react';

// The studio page renders this landing only for signed-out visitors, but every client
// module reachable from the page is bundled into its initial entry. Loading the
// landing-only client code through React.lazy keeps next/link, the next/dynamic
// runtime and the feature launcher out of the signed-in studio bundle. SSR still
// renders the full landing markup.
const PublicLandingFeatures = lazy(() => import('@/components/landing/public-landing-features')
  .then((module) => ({ default: module.PublicLandingFeatures })));
const PublicBrandLink = lazy(() => import('./landing-brand-link')
  .then((module) => ({ default: module.PublicBrandLink })));

export function LazyPublicLandingFeatures({ defaultUrl }: { defaultUrl: string }) {
  return <Suspense fallback={null}><PublicLandingFeatures defaultUrl={defaultUrl} /></Suspense>;
}

export function LazyPublicBrandLink({ children }: { children: ReactNode }) {
  return <Suspense fallback={null}><PublicBrandLink>{children}</PublicBrandLink></Suspense>;
}
