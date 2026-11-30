import { app, ipcMain } from "electron"
import type { IpcMainInvokeEvent } from "electron"
import type { WslServersController } from "./servers"
import { requireWslIpcString, requireWslIpcStrings } from "./policy"
import type { WslServersState } from "../../preload/types"
import { nativeT } from "../native-translations"
import { requireTrustedSender } from "../ipc-trusted-sender"
import { rendererDevUrl } from "../renderer-origin"

function trusted(event: IpcMainInvokeEvent, channel: string) {
  requireTrustedSender(event, rendererDevUrl(app.isPackaged, process.env.ELECTRON_RENDERER_URL), channel)
}

export function registerWslIpcHandlers(controller: WslServersController | undefined) {
  if (process.platform !== "win32") {
    registerUnavailableWslIpcHandlers()
    return
  }
  if (!controller) throw new Error("WSL servers controller was not initialized")

  const subscriptions = new Map<number, () => void>()
  const unsubscribe = (id: number) => {
    const off = subscriptions.get(id)
    if (!off) return
    off()
    subscriptions.delete(id)
  }

  app.once("will-quit", () => {
    subscriptions.forEach((off) => off())
    subscriptions.clear()
  })

  ipcMain.handle("wsl-servers-subscribe", (event) => {
    trusted(event, "wsl-servers-subscribe")
    const id = event.sender.id
    if (subscriptions.has(id)) return
    subscriptions.set(
      id,
      controller.subscribe((payload) => {
        if (event.sender.isDestroyed()) {
          unsubscribe(id)
          return
        }
        event.sender.send("wsl-servers-event", payload)
      }),
    )
    event.sender.once("destroyed", () => unsubscribe(id))
  })
  ipcMain.handle("wsl-servers-unsubscribe", (event) => {
    trusted(event, "wsl-servers-unsubscribe")
    unsubscribe(event.sender.id)
  })
  ipcMain.handle("wsl-servers-get-state", (event) => {
    trusted(event, "wsl-servers-get-state")
    return controller.getState()
  })
  ipcMain.handle("wsl-servers-probe-runtime", (event) => {
    trusted(event, "wsl-servers-probe-runtime")
    return controller.probeRuntime()
  })
  ipcMain.handle("wsl-servers-refresh-distros", (event) => {
    trusted(event, "wsl-servers-refresh-distros")
    return controller.refreshDistros()
  })
  ipcMain.handle("wsl-servers-install-wsl", (event) => {
    trusted(event, "wsl-servers-install-wsl")
    return controller.installWsl()
  })
  ipcMain.handle("wsl-servers-install-distro", (event: IpcMainInvokeEvent, name: string) => {
    trusted(event, "wsl-servers-install-distro")
    return controller.installDistro(requireWslIpcString("distro", name))
  })
  ipcMain.handle("wsl-servers-probe-addable", (event: IpcMainInvokeEvent, distros: string[]) => {
    trusted(event, "wsl-servers-probe-addable")
    return controller.probeAddable(requireWslIpcStrings("distro", distros))
  })
  ipcMain.handle("wsl-servers-install-server", (event: IpcMainInvokeEvent, name: string) => {
    trusted(event, "wsl-servers-install-server")
    return controller.installServer(requireWslIpcString("distro", name))
  })
  ipcMain.handle("wsl-servers-open-terminal", (event: IpcMainInvokeEvent, name: string) => {
    trusted(event, "wsl-servers-open-terminal")
    return controller.openTerminal(requireWslIpcString("distro", name))
  })
  ipcMain.handle("wsl-servers-add", (event: IpcMainInvokeEvent, distro: string) => {
    trusted(event, "wsl-servers-add")
    return controller.addServer(requireWslIpcString("distro", distro))
  })
  ipcMain.handle("wsl-servers-remove", (event: IpcMainInvokeEvent, id: string) => {
    trusted(event, "wsl-servers-remove")
    return controller.removeServer(requireWslIpcString("server id", id))
  })
  ipcMain.handle("wsl-servers-start", (event: IpcMainInvokeEvent, id: string) => {
    trusted(event, "wsl-servers-start")
    return controller.startServer(requireWslIpcString("server id", id))
  })
}

function registerUnavailableWslIpcHandlers() {
  const unavailable = () => {
    throw new Error(nativeT("desktop.wsl.error.windowsOnly"))
  }
  const state = (): WslServersState => ({
    runtime: {
      available: false,
      version: null,
      error: nativeT("desktop.wsl.error.windowsOnly"),
    },
    installed: [],
    online: [],
    distroProbes: {},
    orchestraChecks: {},
    pendingRestart: false,
    servers: [],
    job: null,
  })

  ipcMain.handle("wsl-servers-subscribe", (event) => {
    event.sender.send("wsl-servers-event", { type: "state", state: state() })
  })
  ipcMain.handle("wsl-servers-unsubscribe", () => undefined)
  ipcMain.handle("wsl-servers-get-state", () => state())
  ipcMain.handle("wsl-servers-probe-runtime", unavailable)
  ipcMain.handle("wsl-servers-refresh-distros", unavailable)
  ipcMain.handle("wsl-servers-install-wsl", unavailable)
  ipcMain.handle("wsl-servers-install-distro", unavailable)
  ipcMain.handle("wsl-servers-probe-addable", unavailable)
  ipcMain.handle("wsl-servers-install-server", unavailable)
  ipcMain.handle("wsl-servers-open-terminal", unavailable)
  ipcMain.handle("wsl-servers-add", unavailable)
  ipcMain.handle("wsl-servers-remove", unavailable)
  ipcMain.handle("wsl-servers-start", unavailable)
}
