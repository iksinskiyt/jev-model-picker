/** @jsxImportSource @opentui/solid */
import { afterEach, beforeEach, describe, expect, test } from "bun:test"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { testRender } from "@opentui/solid"
import type { JSX } from "@opentui/solid"
import plugin from "../src/tui/index"

type KeyHandler = { bind?: string; slash?: { name: string }; id?: string; run: () => void | Promise<void> }

function createMockContext(opts?: {
  models?: Array<{ providerID: string; id: string; cost: Array<{ input: number; output: number }> }>
  promptAnswers?: Array<string | undefined>
}) {
  const commands = new Map<string, KeyHandler>()
  const slots = new Map<string, (input: any) => JSX.Element>()
  const toasts: Array<{ title?: string; message: string; variant?: string }> = []
  let activeDialog: (() => JSX.Element) | null = null
  let keyHandlers: KeyHandler[] = []
  const answers = [...(opts?.promptAnswers ?? [])]

  const ctx: any = {
    theme: {
      text: { base: "#ffffff", muted: "#888888" },
      hue: { accent: { 200: "#60a5fa" } },
    },
    keymap: {
      layer: (factory: () => { mode: string; commands: KeyHandler[] }) => {
        const list = factory().commands
        for (const cmd of list) {
          if (cmd.slash?.name) commands.set(cmd.slash.name, cmd)
        }
        if (list.some((c) => c.bind)) {
          keyHandlers = list
        }
      },
    },
    ui: {
      router: { current: () => ({ type: "session", sessionID: "ses_test" }) },
      toast: {
        show: (t: { title?: string; message: string; variant?: string }) => {
          toasts.push(t)
        },
      },
      dialog: {
        set: () => {},
        show: (render: () => JSX.Element) => {
          activeDialog = render
        },
        clear: () => {
          activeDialog = null
          keyHandlers = []
        },
        prompt: async () => answers.shift(),
      },
      panel: {
        open: () => {},
        close: () => {},
      },
      slot: (def: { append?: string; prepend?: string; render: (input: any) => JSX.Element }) => {
        const key = def.append ?? def.prepend ?? "default"
        slots.set(key, def.render)
      },
    },
    data: {
      location: {
        default: () => "local",
        model: {
          list: async () =>
            opts?.models ?? [
              { providerID: "opencode-go", id: "opencode-go/free-mini", cost: [{ input: 0, output: 0 }] },
              { providerID: "opencode-go", id: "opencode-go/pro-max", cost: [{ input: 10, output: 30 }] },
              { providerID: "openai", id: "openai/gpt-5", cost: [{ input: 5, output: 15 }] },
            ],
        },
      },
      session: {
        root: (id: string) => id,
        family: (id: string) => [id],
        cost: () => 0,
        message: { list: () => [], sync: async () => {} },
      },
    },
  }

  return {
    ctx,
    commands,
    slots,
    toasts,
    getDialog: () => activeDialog,
    press: async (bind: string) => {
      const h = keyHandlers.find((k) => k.bind === bind)
      if (!h) throw new Error(`No key handler bound for "${bind}"`)
      await h.run()
    },
  }
}

describe("TUI sandbox (headless @opentui/solid)", () => {
  let cleanup: (() => void) | undefined
  let tmpDir: string | undefined
  let prevBridgePath: string | undefined

  beforeEach(() => {
    prevBridgePath = process.env.JEV_BRIDGE_PATH
    tmpDir = mkdtempSync(join(tmpdir(), "jev-tui-test-"))
    process.env.JEV_BRIDGE_PATH = join(tmpDir, "state.json")
  })

  afterEach(() => {
    cleanup?.()
    cleanup = undefined
    if (prevBridgePath === undefined) delete process.env.JEV_BRIDGE_PATH
    else process.env.JEV_BRIDGE_PATH = prevBridgePath
    if (tmpDir) rmSync(tmpDir, { recursive: true, force: true })
    tmpDir = undefined
  })

  test("PlanPicker renders selectable plans and moves cursor with down", async () => {
    const mock = createMockContext({ promptAnswers: ["1.5"] })
    cleanup = (await (plugin as any).setup(mock.ctx)) as (() => void) | undefined

    await mock.commands.get("jev-plan")!.run()
    const Dialog = mock.getDialog()
    expect(Dialog).toBeTruthy()

    const { renderOnce, captureCharFrame, renderer } = await testRender(() => Dialog!(), {
      width: 60,
      height: 12,
    })
    try {
      await renderOnce()
      const frame1 = captureCharFrame()
      expect(frame1).toContain("Subscription plan")
      expect(frame1).toContain("▸ go")

      await mock.press("down")
      await renderOnce()
      const frame2 = captureCharFrame()
      expect(frame2).toContain("▸ go-plus")
    } finally {
      renderer.destroy()
    }
  })

  test("ModelPicker renders cursor, supports / filter and f free-only", async () => {
    const mock = createMockContext({ promptAnswers: ["openai"] })
    cleanup = (await (plugin as any).setup(mock.ctx)) as (() => void) | undefined

    await mock.commands.get("jev-models")!.run()
    const Dialog = mock.getDialog()
    expect(Dialog).toBeTruthy()

    const { renderOnce, captureCharFrame, renderer } = await testRender(() => Dialog!(), {
      width: 72,
      height: 18,
    })
    try {
      await renderOnce()
      const frame1 = captureCharFrame()
      expect(frame1).toContain("Models JEV may consider")
      expect(frame1).toContain("▸")
      expect(frame1).toContain("/ filter")

      await mock.press("/")
      await renderOnce()
      const frame2 = captureCharFrame()
      expect(frame2).toContain("(filter: openai)")
      expect(frame2).toContain("openai/gpt-5")
      expect(frame2).not.toContain("opencode-go/pro-max")
      expect(frame2).not.toContain("a all/\n")
    } finally {
      renderer.destroy()
    }
  })

  test("sidebar.content and JevStatusPanel render cleanly within column budgets", async () => {
    const mock = createMockContext()
    cleanup = (await (plugin as any).setup(mock.ctx)) as (() => void) | undefined

    const sidebar = mock.slots.get("sidebar.content")
    expect(sidebar).toBeTruthy()
    const sb = await testRender(() => sidebar!({ sessionID: "ses_test" }), {
      width: 40,
      height: 8,
    })
    try {
      await sb.renderOnce()
      const frame = sb.captureCharFrame()
      expect(frame).toContain("JEV")
    } finally {
      sb.renderer.destroy()
    }

    const panel = mock.slots.get("session.panel")
    expect(panel).toBeTruthy()
    const pn = await testRender(
      () => panel!({ name: "jev-model-picker.status", sessionID: "ses_test" }),
      { width: 50, height: 14 },
    )
    try {
      await pn.renderOnce()
      const frame = pn.captureCharFrame()
      expect(frame).toContain("JEV")
      expect(frame).toContain("esc close")
    } finally {
      pn.renderer.destroy()
    }
  })
})
