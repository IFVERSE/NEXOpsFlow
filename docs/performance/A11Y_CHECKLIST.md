# Accessibility verification checklist

Use this checklist on desktop with keyboard only and on a touch device.

- Start from the skip link and press Enter. Confirm focus lands on the main content. Toggle the theme and repeat.
- Open the mobile drawer with More. Tab past the last item and confirm focus stays inside the drawer. Close with Escape and check that focus returns to More.
- Open a workspace filter and a task detail. Repeat the focus and Escape checks. On mobile, dismiss with Close and with a downward swipe on the handle. Check the sheet with an onscreen keyboard open.
- Press `/` to open command search. Enter a query, move through the results with the arrow keys, and press Enter. Escape should close search even when the input has a query. Check `?` and the `G` then key shortcuts from an ordinary page and from inside a text field.
- Force a task write error. Listen for the failure announcement and confirm the status rolls back. Retry and reopen the task. Confirm that approval and submission wait for the server.
- With reduced motion enabled, confirm the drawer, route reveal and button press work without animation.
- Repeat the navigation and announcements with a screen reader. Check the selected command, dialog name, active workspace area, and task result.

The Playwright suites cover keyboard focus, Escape, reduced motion, axe, status rollback and confirmation with Chromium. Use real devices and a screen reader for the remaining manual checks.
