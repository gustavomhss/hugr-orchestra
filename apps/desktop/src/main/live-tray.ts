import { app, Menu, nativeImage, Tray } from "electron"
import { join } from "node:path"

import { elapsed } from "./live-elapsed"
import type { LiveLoop } from "./live-loop"
import { iconsDir } from "./windows"

// The menu-bar item for meetings: elapsed time while one runs, and the few actions that matter without the window.

export function registerLiveTray(options: { loop: LiveLoop; open: (url: string) => void }) {
  if (process.platform !== "darwin") return { destroy: () => {} }
  // The "Template" suffix makes macOS tint the icon for the menu bar; the @2x file beside it is picked up on its own.
  const tray = new Tray(nativeImage.createFromPath(join(iconsDir(), "trayTemplate.png")))
  const state = {
    timer: undefined as ReturnType<typeof setInterval> | undefined,
    last: undefined as { id: string; title: string } | undefined,
  }

  const render = () => {
    const run = options.loop.runState()
    if (run.running) state.last = { id: run.meetingID, title: run.title }
    tray.setTitle(run.running ? `● ${elapsed(Date.now() - run.startedAt)}` : "")
    const last = state.last
    tray.setContextMenu(
      Menu.buildFromTemplate([
        run.running
          ? { label: "Stop meeting", click: () => void options.loop.stop().catch(() => console.warn("Could not stop the live meeting.")) }
          : { label: "Start meeting", click: () => void options.loop.start().catch(() => console.warn("Could not start the live meeting.")) },
        { label: "Open", click: () => options.open("orchestra://live") },
        ...(last ? [{ label: last.title, click: () => options.open(`orchestra://live?meeting=${encodeURIComponent(last.id)}`) }] : []),
      ]),
    )
  }

  const unsubscribe = options.loop.onRunState((run) => {
    clearInterval(state.timer)
    state.timer = run.running ? setInterval(render, 1000) : undefined
    render()
  })
  render()

  const destroy = () => {
    unsubscribe()
    clearInterval(state.timer)
    tray.destroy()
  }
  app.once("will-quit", destroy)
  return { destroy }
}
