## Editor interactions

For every change and review, start with what a person would expect the gesture to do on the item they chose. Prefer familiar controls. Check what is selected, what changes, and whether the user stays on the same print.

- A click or tap selects or inspects a photo. A right-click opens actions for the item under the pointer. Provide a keyboard and touch path for those actions.
- Dragging from Photos places a copy in the chosen frame. A swap requires an explicit action between two photos on the current print. Keep the rest of the project and the user's view intact.
- A layout change affects only the current print. Preserve hidden positions and their edits for larger layouts. Never move photos between prints or create prints as a side effect of choosing a layout.
- Importing to Photos changes the library only. Autofill uses unused photos in order and fills empty frames on the active print first. Show the exact number of additional prints before creating any.
- Keep the interface self-explanatory. Use concise control labels and feedback. Keep development notes and change summaries out of the app.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
