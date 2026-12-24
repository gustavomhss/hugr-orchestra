// Internal invocation seam, never an advertised tool or execution grant.
import { Context, Effect } from "effect"
import type { BashOutput } from "./bash-output"

// A registration is genuine only when it was installed from the actual builtin leaf.
// Names and provider tool schemas are not proof of native provenance.
const builtins = new WeakSet<object>()
const registrations = new WeakSet<object>()
export function nativeBash<T extends object>(tool: T): T { builtins.add(tool); return tool }
export function registration(tool: object, identity: object) { if (builtins.has(tool)) registrations.add(identity) }
export const canonical = (identity: object) => registrations.has(identity)

export type Dispatch = {
  readonly sessionID: string
  readonly callID: string
  readonly messageID: string
  readonly run: (input: { readonly command: string; readonly background?: boolean; readonly workdir?: string;
    readonly timeout?: number }, cwd: string) => Effect.Effect<BashOutput.Output | undefined>
}
export const Current = Context.Reference<Dispatch | undefined>("orchestra/VerificationD1Dispatch", {
  defaultValue: () => undefined,
})

const readers = new WeakSet<object>()
const readerRegistrations = new WeakMap<object, object>()
export function evidenceReader<T extends object>(tool: T): T { readers.add(tool); return tool }
export function registerReader(tool: object, identity: object) { if (readers.has(tool)) readerRegistrations.set(identity, tool) }
export const canonicalReader = (identity: object, tool: object) => readerRegistrations.get(identity) === tool

// Exact actual runner-owned manual D2 invocation, never provided by tool input.
export const ReaderCurrent = Context.Reference<{
  readonly decisionAttemptID: string
  readonly sessionID: string
  readonly callID: string
  readonly messageID: string
  readonly registration: object
} | undefined>("orchestra/VerificationReaderDispatch", { defaultValue: () => undefined })
