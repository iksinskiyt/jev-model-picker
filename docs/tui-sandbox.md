# TUI Sandbox & Visual Debugging

`src/tui/index.tsx` can be rendered and debugged headlessly outside a live OpenCode instance using `@opentui/solid`'s `testRender` and `@opentui/core/testing`.

## Running the Sandbox Tests

`bunfig.toml` preloads `@opentui/solid/preload` for `bun test`, so run:

```bash
bun test test/tui.test.tsx
```

## Capturing Frames ("Screenshots")

Inside a test or one-off script, mount any dialog or slot component with `testRender` and inspect `captureCharFrame()` at realistic terminal dimensions:

- **Sidebar (`sidebar.content`):** `width: 40` (content budget is 36 cols)
- **Medium dialogs (`PlanPicker`, `ModelPicker`):** `width: 68`
- **Status panel (`JevStatusPanel`):** `width: 50`

```ts
const { renderOnce, captureCharFrame, renderer } = await testRender(
  () => Dialog(),
  { width: 68, height: 16 },
)
try {
  await renderOnce()
  console.log(captureCharFrame())
} finally {
  renderer.destroy()
}
```

## What to Check on Every UI Change

1. **No mid-word wraps** in footers, headers, or 36-column sidebar rows.
2. **Active cursor (`▸`)** is visible and moves on `up`/`down`.
3. **State isolation:** Set `process.env.JEV_BRIDGE_PATH` to a temp file so sandbox runs never touch your real `state.json`.
4. **Cleanup:** Always call the cleanup function returned by `plugin.setup(ctx)` and `renderer.destroy()` so `setInterval` timers don't leak.

## Limitations

A mock `Context` tests your SolidJS components, layout, and keybinds, but not OpenCode host-owned behavior (e.g., whether `ui.dialog.prompt()` stacks on top of `ui.dialog.show()` or replaces it). For host-exact integration, launch an isolated `opencode` instance with a temp config dir.
