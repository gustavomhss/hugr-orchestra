import type {
  LiveHotkey,
  LiveHotkeyAction,
  LivePermission,
  LiveReadiness,
  LiveRecoveryAction,
  LiveRecoverySnapshot,
  LiveRunState,
  LiveSettings,
  LiveSource,
} from "@orchestra/app/live"
import type { DesktopMenuAction } from "@orchestra/app/desktop-menu"
import type { WslServersPlatform } from "@orchestra/app/wsl/types"
import type { UpdaterState } from "@orchestra/app/updater"
import type { DesktopNativeBundle } from "@orchestra/app/i18n/desktop-native"
import type { NativeTitlebarFrame } from "@orchestra/app/native-titlebar"
import type { ResponseDownloadAPI } from "./response-download"
import type { ActivityStop } from "@orchestra/schema/activity-stop"
import type { ActivityStopQuery } from "@orchestra/schema/activity-stop-query"
import type { ActivityEmpty } from "@orchestra/schema/activity-empty"
import type { ActivityFreeze } from "@orchestra/schema/activity-freeze"
import type { ActivityArm } from "@orchestra/schema/activity-arm"
import type { ActivityApply } from "@orchestra/schema/activity-apply"
import type { ActivityMove } from "@orchestra/schema/activity-move"
import type { ActivityRestore } from "@orchestra/schema/activity-restore"
import type { ActivityAttestation } from "@orchestra/schema/activity-attestation"
export type {
  WslDistroProbe,
  WslInstalledDistro,
  WslJob,
  WslOnlineDistro,
  WslOrchestraCheck,
  WslRuntimeCheck,
  WslServerConfig,
  WslServerItem,
  WslServerRuntime,
  WslServersEvent,
  WslServersState,
} from "@orchestra/app/wsl/types"

export type ServerReadyData = {
  url: string
  username: string | null
  password: string | null
  // True when main saw the server answer its health check before it reported ready, so the renderer need not ask again.
  healthChecked: boolean
}

export type WslServersAPI = WslServersPlatform
export type UpdaterAPI = {
  subscribe: (cb: (state: UpdaterState) => void) => Promise<() => void>
  check: () => Promise<UpdaterState>
  install: () => Promise<void>
}

export type LinuxDisplayBackend = "wayland" | "auto"
export type TitlebarTheme = {
  mode: "light" | "dark"
  scheme?: "system" | "light" | "dark"
}
export type FatalRendererError = {
  error: string
  url: string
  version?: string
  platform: string
  os?: string
}

export type JanitorAPI = {
  getReport: () => Promise<{ report: string; source: string | null } | null>
  publish: (report: string, notify?: boolean, source?: string | null) => Promise<boolean>
  snooze: (minutes: number, source?: string | null) => Promise<boolean>
  dismiss: (source?: string | null) => Promise<boolean>
  onReport: (cb: (event: { report: string; notify: boolean; source: string | null }) => void) => () => void
}

export type AppDockEvent =
  | { type: "shortcut"; payload: { identity: { tabID: string; generation: number }; command: "address" | "new-tab" | "close-tab" } }
  | {
      type: "state"
      payload: {
        tabID: string
        generation: number
        url: string
        title: string
        favicon?: string
        loading: boolean
        audible: boolean
        canGoBack: boolean
        canGoForward: boolean
      }
    }
  | { type: "tab-opened" | "tab-opened-background"; payload: { tabID: string; generation: number; url: string } }
  | { type: "tab-selected"; payload: { tabID: string; generation: number } }
  | { type: "tab-evicted"; payload: { tabID: string; generation: number } }
  | {
      type: "tab-crashed"
      payload: { identity: { tabID: string; generation: number }; reason: "crashed" | "killed" | "oom" }
    }
  | { type: "tab-recovered"; payload: { tabID: string; generation: number; url: string } }
  | {
      type: "download"
      payload: {
        id: string
        tabID: string
        generation: number
        filename: string
        receivedBytes: number
        totalBytes: number
        state: "progressing" | "paused" | "completed" | "cancelled" | "interrupted"
      }
    }
  | {
      type: "permission"
      payload: { identity: { tabID: string; generation: number }; permission: string; state: "denied" }
    }
  | { type: "fullscreen"; payload: { identity: { tabID: string; generation: number }; enabled: boolean } }
  | {
      type: "navigation-error"
      payload: { identity: { tabID: string; generation: number }; code: "blocked" | "failed"; url: string }
    }

export type AppDockManifest = {
  version: 1
  revision: number
  profiles: { id: string; name: string }[]
  activeProfileID: string
  tabs: Record<string, { url: string; pinned: boolean }[]>
  bookmarks: string[]
  history: string[]
}

export type AppDockManifestUpdate = { status: "updated" | "conflict"; manifest: AppDockManifest }

export type ElectronAPI = import("@orchestra/app/app-dock-linux").AppDockLinuxAPI & {
  readActivityApply: (serverURL: string) => Promise<ActivityApply.State | undefined>
  applyActivityQuarantine: (serverURL: string, request: ActivityApply.Request) => Promise<ActivityApply.Receipt | undefined>
  activityMoveState: (serverURL: string, cursor?: string) => Promise<ActivityMove.Snapshot | undefined>
  activityMoveItem: (serverURL: string, request: ActivityMove.PreviewRequest) => Promise<ActivityMove.Receipt | "unconfirmed" | undefined>
  readActivityRestore: (serverURL: string, request?: ActivityRestore.Request) => Promise<ActivityRestore.State | undefined>
  restoreActivityQuarantine: (serverURL: string, request: ActivityRestore.Request) => Promise<ActivityRestore.Attempt | undefined>
  inspectActivityArm: (serverURL: string) => Promise<ActivityArm.PlanSnapshot | undefined>
  armActivityQuarantine: (serverURL: string, request: ActivityArm.Request) => Promise<ActivityArm.Receipt | undefined>
  discoverActivityAttestation: (serverURL: string, claim?: ActivityAttestation.CheckoutClaim) => Promise<ActivityAttestation.CheckoutPairs | ActivityAttestation.CheckoutBinding | undefined>
  attestActivityCheckout: (serverURL: string, binding: ActivityAttestation.CheckoutBinding) => Promise<ActivityAttestation.Receipt | undefined>
  attestActivityObject: (serverURL: string, request: ActivityAttestation.Request) => Promise<ActivityAttestation.Receipt | undefined>
  isActivityStopQueryAvailable: (serverURL: string) => Promise<boolean>
  stopActivityQuery: (serverURL: string, query: string) => Promise<ActivityStopQuery.Result | undefined>
  stopActivityTree: (serverURL: string, request: ActivityStop.Request) => Promise<ActivityStop.Receipt | undefined>
  emptyActivityQuarantine: (serverURL: string) => Promise<ActivityEmpty.Receipt | undefined>
  readActivityQuarantine: (serverURL: string) => Promise<ActivityEmpty.Snapshot | undefined>
  readActivityFreeze: (serverURL: string, request: ActivityFreeze.Read) => Promise<ActivityFreeze.State | undefined>
  freezeActivityMember: (serverURL: string, request: ActivityFreeze.Request) => Promise<ActivityFreeze.Receipt | undefined>
  appDockOpen: (
    url: string,
    bounds: { x: number; y: number; width: number; height: number },
    profile?: string,
  ) => Promise<{ tabID: string; generation: number; url: string }>
  appDockList: () => Promise<Array<{ tabID: string; generation: number; url: string; active: boolean }>>
  appDockDeleteProfile: (profileID: string) => Promise<void>
  // Resize, Hide and Select name the tab and generation they target; the desktop ignores stale ones.
  appDockResize: (
    tab: { tabID: string; generation: number },
    bounds: { x: number; y: number; width: number; height: number },
  ) => Promise<void>
  appDockHide: (tab: { tabID: string; generation: number }) => Promise<void>
  appDockOcclude: (occluded: boolean) => Promise<void>
  appDockClose: () => Promise<void>
  appDockCloseTab: (tabID: string) => Promise<void>
  appDockRecoverTab: (tabID: string) => Promise<{ tabID: string; generation: number; url: string }>
  appDockCloseTabs: (tabID: string, scope: "others" | "right", order?: string[]) => Promise<void>
  appDockSelect: (
    tab: { tabID: string; generation: number },
    bounds: { x: number; y: number; width: number; height: number },
  ) => Promise<void>
  appDockNavigate: (tabID: string, url: string) => Promise<{ ok: boolean; url: string }>
  appDockCommand: (tabID: string, command: "back" | "forward" | "reload") => Promise<void>
  appDockEvent: (callback: (event: AppDockEvent) => void) => () => void
  appDockFind: (tabID: string, text: string, forward: boolean) => Promise<number>
  appDockStopFind: (tabID: string) => Promise<void>
  appDockFindResult: (
    callback: (result: {
      tabID: string
      generation: number
      requestID: number
      activeMatchOrdinal: number
      matches: number
      finalUpdate: boolean
    }) => void,
  ) => () => void
  appDockZoom: (tabID: string, factor?: number) => Promise<number>
  appDockCancelDownload: (downloadID: string) => Promise<void>
  appDockOpenDownload: (downloadID: string) => Promise<void>
  appDockFullscreen: (tabID: string, enabled: boolean) => Promise<void>
  appDockGetManifest: () => Promise<AppDockManifest>
  appDockUpdateManifest: (expectedRevision: number, manifest: AppDockManifest) => Promise<AppDockManifestUpdate>
  killSidecar: () => Promise<void>
  installCli: () => Promise<string>
  awaitInitialization: () => Promise<ServerReadyData>
  wslServers: WslServersAPI
  updater: UpdaterAPI
  consumeInitialDeepLinks: () => Promise<string[]>
  getDefaultServerUrl: () => Promise<string | null>
  setDefaultServerUrl: (url: string | null) => Promise<void>
  isFirstLaunchOnboardingPending: () => Promise<boolean>
  confirmFirstLaunchOnboarding: () => Promise<void>
  isOldLayoutEligible: () => Promise<boolean>
  getDisplayBackend: () => Promise<LinuxDisplayBackend | null>
  setDisplayBackend: (backend: LinuxDisplayBackend | null) => Promise<void>
  checkAppExists: (appName: string) => Promise<boolean>
  resolveAppPath: (appName: string) => Promise<string | null>
  storeGet: (name: string, key: string) => Promise<string | null>
  storeSet: (name: string, key: string, value: string) => Promise<void>
  storeDelete: (name: string, key: string) => Promise<void>
  storeClear: (name: string) => Promise<void>
  storeKeys: (name: string) => Promise<string[]>
  storeLength: (name: string) => Promise<number>
  draftGet: (key: string) => Promise<string | null>
  draftSet: (key: string, value: string) => Promise<void>
  draftDelete: (key: string) => Promise<void>
  draftBlobPut: (data: ArrayBuffer) => Promise<string>
  draftBlobGet: (id: string) => Promise<ArrayBuffer | null>
  janitor: JanitorAPI

  getWindowID: () => Promise<string>
  onBeforeUnload: (handler: () => Promise<void>) => () => void
  onMenuCommand: (cb: (id: string) => void) => () => void
  onDeepLink: (cb: (urls: string[]) => void) => () => void

  openDirectoryPicker: (opts?: {
    multiple?: boolean
    title?: string
    defaultPath?: string
  }) => Promise<string | string[] | null>
  openFilePicker: (opts?: {
    multiple?: boolean
    title?: string
    defaultPath?: string
    extensions?: string[]
  }) => Promise<{ token: string; files: { path: string; name: string; size: number }[] } | null>
  readPickedFile: (token: string, path: string) => Promise<ArrayBuffer>
  releasePickedFiles: (token: string) => Promise<void>
  getPathForFile: (file: File) => string
  saveFilePicker: (opts?: { title?: string; defaultPath?: string }) => Promise<string | null>
  responseDownload: ResponseDownloadAPI
  openExternal: (url: string) => void
  openLocalFile: (url: string) => void
  openPath: (path: string, app?: string) => Promise<import("../main/apps").OpenPathResult>
  revealPath: (path: string) => Promise<boolean>
  readClipboardImage: () => Promise<{ buffer: ArrayBuffer; width: number; height: number } | null>
  getWindowFocused: () => Promise<boolean>
  getWindowFullscreen: () => Promise<boolean>
  onWindowFullscreenChanged: (cb: (fullscreen: boolean) => void) => () => void
  setWindowFocus: () => Promise<void>
  showWindow: () => Promise<void>
  relaunch: () => void
  getZoomFactor: () => Promise<number>
  setZoomFactor: (factor: number) => Promise<void>
  // Hides the live seat overlay from screen sharing and recordings; on by default.
  getLiveOverlayContentProtection: () => Promise<boolean>
  setLiveOverlayContentProtection: (enabled: boolean) => Promise<void>
  // Starts a meeting with the live seat: capture, transcription and the overlay. Refused while one runs or with no key.
  startLiveMeeting: (
    title?: string,
  ) => Promise<
    { ok: true; meetingID: string } | { ok: false; reason: "running" | "no-key" | "server" | "capture" | "permission" }
  >
  stopLiveMeeting: () => Promise<void>
  getLiveMeetingRunning: () => Promise<boolean>
  // The speech-to-text key is write-only from the renderer; an empty key clears it.
  hasLiveTranscriptionKey: () => Promise<boolean>
  setLiveTranscriptionKey: (key: string) => Promise<void>
  getLiveReadiness: () => Promise<LiveReadiness>
  requestLivePermission: (source: LiveSource) => Promise<LivePermission>
  onLiveLevels: (cb: (levels: Record<LiveSource, number>) => void) => () => void
  getLiveRecoverySnapshot: () => Promise<LiveRecoverySnapshot>
  retryLiveRecovery: (id: string) => Promise<LiveRecoveryAction>
  finishLiveRecovery: (id: string) => Promise<LiveRecoveryAction>
  exportLiveRecovery: (id: string) => Promise<LiveRecoveryAction>
  discardLiveRecovery: (id: string) => Promise<LiveRecoveryAction>
  getLiveRunState: () => Promise<LiveRunState>
  onLiveRunState: (cb: (state: LiveRunState) => void) => () => void
  renameLiveMeeting: (meetingID: string, title: string) => Promise<void>
  getLiveSettings: () => Promise<LiveSettings>
  setLiveSettings: (patch: Partial<LiveSettings>) => Promise<LiveSettings>
  getLiveHotkeys: () => Promise<LiveHotkey[]>
  setLiveHotkey: (
    action: LiveHotkeyAction,
    accelerator: string,
  ) => Promise<{ ok: true } | { ok: false; reason: "conflict" | "invalid" }>
  resetLiveHotkeys: () => Promise<LiveHotkey[]>
  getCaffeinate: () => Promise<boolean>
  setCaffeinate: (enabled: boolean) => Promise<void>
  onCaffeinateChanged: (cb: (enabled: boolean) => void) => () => void
  getPinchZoomEnabled: () => Promise<boolean>
  setPinchZoomEnabled: (enabled: boolean) => Promise<void>
  onPinchZoomEnabledChanged: (cb: (enabled: boolean) => void) => () => void
  onZoomFactorChanged: (cb: (factor: number) => void) => () => void
  setTitlebar: (theme: TitlebarTheme) => Promise<void>
  setTitlebarFrame: (frame?: NativeTitlebarFrame) => Promise<void>
  /** Report which menu commands are currently available so the native menu can enable or disable them */
  setMenuAvailability: (commands: string[]) => void
  runDesktopMenuAction: (action: DesktopMenuAction) => Promise<void>
  setBackgroundColor: (color: string) => Promise<void>
  exportDebugLogs: () => Promise<string>
  setForceFocus: (enabled: boolean) => Promise<void>
  recordFatalRendererError: (error: FatalRendererError) => Promise<void>
  setNativeTranslations: (bundle: DesktopNativeBundle) => Promise<void>
}
