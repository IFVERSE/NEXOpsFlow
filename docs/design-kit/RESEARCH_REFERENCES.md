# Research References

The links below are official documentation used to ground the implementation recommendations. Check them again during implementation because framework APIs and compatibility can change.

## Next.js
- App Router: https://nextjs.org/docs/app
- Server and Client Components: https://nextjs.org/docs/app/getting-started/server-and-client-components
- Route Handlers: https://nextjs.org/docs/app/getting-started/route-handlers
- Layouts and Pages: https://nextjs.org/docs/app/getting-started/layouts-and-pages

## Tailwind CSS
- Responsive design and mobile-first breakpoints: https://tailwindcss.com/docs/responsive-design

## Supabase
- Database overview: https://supabase.com/docs/guides/database/overview
- Auth architecture: https://supabase.com/docs/guides/auth/architecture
- Row Level Security: https://supabase.com/docs/guides/database/postgres/row-level-security

## TanStack Query
- Optimistic updates: https://tanstack.com/query/latest/docs/framework/react/guides/optimistic-updates

## Research notes
- Next.js App Router documentation describes layouts, Server Components, Suspense, and Server Functions as core primitives.
- Next.js recommends Client Components where state, event handlers, lifecycle behavior, or browser APIs are needed; use Server Components for suitable server-side reads.
- Tailwind documents mobile-first responsive variants and container queries.
- Supabase recommends enabling RLS on exposed tables and testing both allowed and denied operations.
- TanStack Query documents optimistic UI patterns and rollback/reconciliation when mutations fail.

No claim is made here that a benchmark, browser compatibility matrix, or production test suite was executed for IRIS.
