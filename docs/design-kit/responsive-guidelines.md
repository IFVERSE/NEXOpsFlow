# Responsive Design Guidelines

## Layout
- Start with the narrowest supported viewport and progressively enhance.
- Prefer CSS Grid for page composition and Flexbox for one-dimensional alignment.
- Use container queries for components reused in differently sized panels.
- Set sensible max-widths for reading content.
- Avoid fixed widths that create horizontal overflow.

## Suggested breakpoints
| Token | Width | Typical adaptation |
|---|---:|---|
| base | <640px | Single column, drawer navigation |
| sm | 640px | Larger spacing, compact two-column cards |
| md | 768px | Tablet navigation and split panels |
| lg | 1024px | Persistent sidebar where appropriate |
| xl | 1280px | Wider workspace grid |
| 2xl | 1536px | Max-width content; avoid excessive stretch |

## Input modes
- Touch: 44×44px target goal, clear pressed state, no hover-only actions.
- Pointer: hover affordances may supplement but never replace labels.
- Keyboard: visible focus, logical tab order, Escape closes transient overlays.
- Assistive tech: semantic controls, names, roles, and state announcements.

## Motion
Use transform and opacity for simple transitions. Avoid animating layout properties when possible. Respect `prefers-reduced-motion`. Motion must communicate state, not decorate every interaction.

## Responsive QA
Test at 360, 390, 768, 1024, 1440, and 1920 CSS pixels, plus 200% zoom and keyboard-only operation.
