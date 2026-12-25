# Interaction patterns

- Let the page layout choose columns by viewport width. Use container queries for records and tiles that also appear in narrow panels. `app/interaction.css` applies shared fluid tokens from `02_design-tokens/design-tokens.json`.
- In workspace routes, check the session and membership before creating the data promise. Pass that promise to `WorkspaceAreaContent` under its own `Suspense` boundary. Keep the title and area controls above the boundary.
- Use `NavigationLink` with viewport prefetch for public primary navigation and intent for public links inside the drawer. Protected links default to prefetch off. The server still checks permissions on each protected read.
- Use `useOptimisticAction` for the reversible task status control. It retains the mutation ID across retries, rolls back to the last confirmed revision on failure and exposes the saved or failed state to the UI. Use `useActionState` when the server must confirm submission, approval or rejection before changing the displayed record.
- Use `OverlayButton` for a focused follow-up such as task details or area filters. Keep ordinary page controls inline. Native dialogs provide the focus trap. Each overlay has a visible dismiss action and returns focus on close.
- Keep the workspace area and filters in the URL. Next.js Link transitions preserve browser history. Typed search in the current command list filters a short array directly. Add deferred search or virtualization when profiling finds a rendering cost at actual list sizes.
- Use the motion tokens for transform and opacity only. `RouteTransition` limits the browser-assisted fade to the workspace area. Browsers without support swap content normally.

```tsx
<NavigationLink href="/knowledge" strategy="intent">Knowledge Centre</NavigationLink>
<OverlayButton title="Filter by status" closeOnLink>
  <NavigationLink href={href(area)}>All</NavigationLink>
</OverlayButton>
```

Run `npm run perf:css` for CSS guardrails, `npm run perf:lab` for cold visits and `npm run perf:lab -- --check` to enforce the recorded budgets. Set `NEXOPS_TRACE_INTERACTIONS=1` for the Playwright CPU-throttled interaction trace and `NEXOPS_ENFORCE_PERF=1` to enforce its long-task and input-event budgets.
