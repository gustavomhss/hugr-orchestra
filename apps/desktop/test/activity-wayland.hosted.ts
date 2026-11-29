import assert from "node:assert/strict"

// The hosted runner owns the nested compositor. Its debug scope observes mapped surfaces.
// Input still comes from the outer X11 seat, whose authentication file is restricted to root.
export async function westonViews(socket: string, runtime: string, pid: number) {
  const command = Bun.spawn(["timeout", "3s", "weston-debug", "scene-graph"], {
    env: { PATH: process.env.PATH, XDG_RUNTIME_DIR: runtime, WAYLAND_DISPLAY: socket },
    stdout: "pipe",
    stderr: "pipe",
  })
  const [scene, diagnostics, exit] = await Promise.all([
    new Response(command.stdout).text(), new Response(command.stderr).text(), command.exited,
  ])
  assert.equal(exit, 0, "Could not read the hosted Weston scene: " + diagnostics)
  return scene.split(/(?=^\s*View \d+ \(role )/m).flatMap((view) => {
    const surface = /^\s*View \d+ \(role xdg_toplevel, PID (\d+), surface ID (\d+),/m.exec(view)
    const position = /^\s*position: \((-?\d+), (-?\d+)\) -> \((-?\d+), (-?\d+)\)/m.exec(view)
    if (!surface || Number(surface[1]) !== pid || !position || view.includes("is not mapped!")) return []
    const viewID = /, (0x[0-9a-f]+)\):/i.exec(view)?.[1]
    const x = Number(position[1])
    const y = Number(position[2])
    if (!viewID || Number(position[3]) <= x || Number(position[4]) <= y) return []
    return [{ viewID, surfaceID: Number(surface[2]), x, y }]
  })
}

// The GTK trace is collected from this isolated packaged process. Join the named xdg toplevel
// to its wl_surface and use the client-reported bounds, which exclude the window shadows.
export function nativeDialogGeometry(trace: string, title: string) {
  const lines = trace.split("\n")
  const titleMatch = lines.findLastIndex((line) => line.endsWith(".set_title(" + JSON.stringify(title) + ")"))
  if (titleMatch < 0) return undefined
  const top = /xdg_toplevel@(\d+)\.set_title/.exec(lines[titleMatch]!)?.[1]
  if (!top) return undefined
  const role = lines.slice(0, titleMatch).findLast((line) => line.endsWith(".get_toplevel(new id xdg_toplevel@" + top + ")"))
  const shell = role && /xdg_surface@(\d+)\.get_toplevel/.exec(role)?.[1]
  if (!shell) return undefined
  const registration = lines.slice(0, titleMatch).findLast((line) =>
    line.includes(".get_xdg_surface(new id xdg_surface@" + shell + ", wl_surface@"))
  const surfaceID = registration && /, wl_surface@(\d+)\)/.exec(registration)?.[1]
  if (!surfaceID) return undefined
  const bounds = lines.findLast((line) => line.includes("xdg_surface@" + shell + ".set_window_geometry("))
  const values = bounds && /\.set_window_geometry\((-?\d+), (-?\d+), (\d+), (\d+)\)/.exec(bounds)
  if (!values) return undefined
  const width = Number(values[3])
  const height = Number(values[4])
  return width > 100 && height > 50 ? { surfaceID: Number(surfaceID), x: Number(values[1]), y: Number(values[2]), width, height } : undefined
}
