# NEXOpsFlow Product & UX Specification

## Product intent
A single adaptive internal application that makes the next action obvious while keeping role-specific complexity out of the way until needed.

## Primary navigation
1. Overview
2. My Workspace
3. Tasks & Workflow
4. Deliverables
5. Performance
6. Knowledge Centre

Settings is a separate, permission-gated destination. Administration, integrations, role management, and system configuration must not be exposed as ordinary primary navigation items.

## Workspace template
Every workspace reuses the same shell and four areas:

| Area | User question | Typical content |
|---|---|---|
| Overview | What is happening? | Assigned work summary, blockers, upcoming deadlines, recent updates |
| My Tasks | What should I do? | Prioritized task list, due dates, status, next action |
| Tools | What helps me do it? | Role-specific tools, templates, checklists, approved integrations |
| Deliverables | What did I submit? | Drafts, submitted items, review state, feedback, approval history |

Seven workspace instances are configured in `design/workspaces.json`. Their display names are provisional because the source instructions did not provide the official seven names.

## Interaction rules
- Show one clear primary action per page or task step.
- Use progressive disclosure for advanced filters and configuration.
- Preserve context when users navigate between task list and detail.
- Use plain-language labels and errors.
- Confirm irreversible actions before execution.
- Provide undo when technically safe.
- Do not rely on color alone for status.
- Keep empty states instructional and specific.
- Make help discoverable without blocking task completion.

## Onboarding
1. Confirm the user's role and assigned workspace.
2. Explain the four workspace areas in a short, skippable sequence.
3. Point to the highest-priority task or a safe sample task.
4. Explain how to submit a deliverable and where to find review feedback.
5. Let users replay the introduction from Help.

## Accessibility and input
- Semantic landmarks and heading order.
- Visible focus indicators.
- Full keyboard operation for menus, dialogs, tabs, and forms.
- Touch targets aim for 44×44 CSS px.
- Respect reduced-motion preference.
- Provide text labels for icon-only controls.
- Keep focus inside modal dialogs while open and return focus to the trigger when closed.
- Avoid hover-only functionality.

## Responsive behavior
- Small screens: drawer navigation, stacked summaries, cards instead of dense tables.
- Medium screens: compact navigation and two-column content where useful.
- Large screens: persistent navigation rail/sidebar and wider data layouts.
- Wide screens: constrain reading width; do not stretch every card to the full viewport.

## Feedback states
Every asynchronous action must have pending, success, and error states. Approval status must be explicit: Draft, Submitted, In Review, Changes Requested, Approved, or Rejected (adapt to IRIS policy).
