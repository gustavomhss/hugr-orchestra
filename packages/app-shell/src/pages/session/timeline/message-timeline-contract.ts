import type { UserActions } from "@orchestra/session-ui/message-part"
import type { Message, SnapshotFileDiff, UserMessage } from "@/v2-wire"
import type { JSX } from "solid-js"
import type { ExecutionEvidenceInput } from "../orchestra-evidence"

export type MessageTimelineProps = {
  actions?: UserActions
  onInitialContentRendered?: () => void
  scroll: { overflow: boolean; bottom: boolean; jump: boolean }
  onResumeScroll: () => void
  setScrollRef: (el: HTMLDivElement | undefined) => void
  onScheduleScrollState: (el: HTMLDivElement) => void
  onAutoScrollHandleScroll: () => void
  onMarkScrollGesture: (target?: EventTarget | null) => void
  hasScrollGesture: () => boolean
  onUserScroll: () => void
  onHistoryScroll: () => void
  onAutoScrollInteraction: (event: MouseEvent) => void
  shouldAnchorBottom: () => boolean
  centered: boolean
  setContentRef: (el: HTMLDivElement) => void
  messages: Message[]
  userMessages: UserMessage[]
  turnDiffs: (userMessageID: string) => SnapshotFileDiff[] | undefined
  anchor: (id: string) => string
  setRevealMessage?: (fn: (id: string) => void) => void
  setScrollToEnd?: (fn: () => void) => void
  setHistoryAnchor?: (handlers: { capture: () => void; restore: (done: boolean) => void }) => void
  renderExecutionEvidence?: (input: ExecutionEvidenceInput) => JSX.Element | undefined
}
