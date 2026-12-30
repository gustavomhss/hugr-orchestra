# HuGR - Fabric — API contract (v0.1: TypeScript)

Status: **FROZEN for v0.1** (2026-10-02, tech lead; Codex review: rework → rework → freeze_after_fixes, fixes applied;
amended in W00: `processes()`, Rust mapping aligned with the core crate) · Owner of this document: the tech lead · v0.2
adds Python and Rust with the same semantics (mapping at the end). Every rule below is a promise; the conformance scenarios and
`GUARANTEES.md` hold the per-OS evidence.

## 1. Surface

```ts
export function run(command: string, args?: readonly string[], options?: RunOptions): Promise<RunResult>;
export function spawn(command: string, args: readonly string[] | undefined, options: SpawnOptions & { pty: PtyOption }): PtyChild;
export function spawn(command: string, args?: readonly string[], options?: SpawnOptions & { pty?: undefined }): PipeChild;
export function spawn(command: string, args?: readonly string[], options?: SpawnOptions): PipeChild | PtyChild;

interface CommonOptions {
  cwd?: string;                                 // default: host cwd
  env?: Record<string, string | null>;          // merged over the inherited env; null removes a variable
  inheritEnv?: boolean;                         // default true; false = only `env` (+ OS-required vars on Windows)
  timeoutMs?: number;                           // whole-run deadline; on expiry the tree is stopped, reason "timeout"
  maxRssBytes?: number;                         // memory cap: RSS of the whole tree, sampled every 250 ms; above it the tree is killed, reason "memory_exceeded"
  graceMs?: number;                             // default 2000; how long the tree gets to wind down (see §5)
  signal?: AbortSignal;                         // cancellation (see §8)
  text?: boolean;                               // default true: UTF-8 strings; false: Uint8Array, lossless
                                                // (index.d.ts types the output by it: string by default, Uint8Array for text: false)
  mergeStderr?: boolean;                        // pipe mode: stderr goes into the stdout pipe at the OS level
}
interface RunOptions extends CommonOptions {
  input?: string | Uint8Array;                  // pipe mode: fed to stdin, then stdin is closed
  maxOutputBytes?: number;                      // per stream, default 16 MiB; exceeding it is an error (see §6)
  pty?: PtyOption;                              // run inside a terminal (see §9)
}
interface SpawnOptions extends CommonOptions {
  stdin?: "closed" | "pipe";                    // pipe mode only; default "closed" (EOF at once)
  pty?: PtyOption;                              // returns a PtyChild (see §9)
}
type PtyOption = true | { cols?: number; rows?: number };   // default 80 x 24

interface Child extends AsyncDisposable {       // what pipe and PTY children share
  readonly pid: number;
  readonly treeId: string;                     // opaque host-local tree identity (amendment below)
  readonly output: AsyncIterable<Chunk>;        // single consumer (see §4)
  lines(): AsyncIterable<Line>;                 // line view of the same single consumer
  readonly droppedBytes: { stdout: number; stderr: number };   // pty output counts as stdout
  write(data: string | Uint8Array): Promise<void>;
  wait(): Promise<Exit>;                        // root process exited (see §5)
  stop(options?: { graceMs?: number }): Promise<Exit>;         // whole tree gone (see §5)
  processes(): Promise<ProcessInfo[]>;          // live processes stop() would end now (see §5)
  observeProcesses(): Promise<ProcessInfo[]>;   // best-effort read with a nonfatal observation deadline
  observeTree?(): Promise<{ members: ProcessInfo[]; physicalFootprintBytes?: number; footprintIdentity?: string }>;
}
interface PipeChild extends Child { closeStdin(): Promise<void>; }
interface PtyChild extends Child { resize(cols: number, rows: number): void; }

interface Chunk { stream: "stdout" | "stderr" | "pty"; data: string | Uint8Array; lostBefore?: number; }
interface Line  { stream: "stdout" | "stderr" | "pty"; text: string; lostBefore?: number; continues?: true; }
interface ProcessInfo { pid: number; parentPid: number | null; name: string | null; }
interface Exit {
  exitCode: number | null;                      // null only when a Unix process was ended by a signal
  signal: string | null;                        // Unix signal name; always null on Windows
  reason: "exit" | "signal" | "killed" | "timeout" | "aborted" | "memory_exceeded";
  success: boolean;                             // reason === "exit" && exitCode === 0
}
interface RunResult extends Exit {
  stdout: string | Uint8Array;                  // complete; pty output lands here
  stderr: string | Uint8Array;                  // complete; empty for pty and for mergeStderr
}
class FabricError extends Error {
  readonly code: "NOT_FOUND" | "NOT_EXECUTABLE" | "INVALID_CWD" | "INVALID_ARGUMENT"
               | "ABORTED" | "OUTPUT_LIMIT" | "CLOSED" | "IO";
  readonly result?: RunResult;                  // what was collected, on ABORTED / OUTPUT_LIMIT / IO from run()
}
```

## 2. Glossary (15 concepts — the parity unit; changing it is a lead decision recorded in PLAN)

run · spawn · cwd · environment (`env`, `inheritEnv`) · terminal (`pty`, `resize`) · timeout · grace ·
cancellation · stdin (`input` for run; `stdin: "pipe"`, `write`, `closeStdin` for spawn) · output limit ·
text vs bytes · output (`output`, `lines`, `mergeStderr`, `droppedBytes`) · Child (`pid`, `treeId`, `wait`, `stop`, `processes`) ·
Exit / RunResult · FabricError.

## 3. Starting a process

- `command` is resolved against the **child's final PATH** (after `env`/`inheritEnv`), plus PATHEXT on Windows.
  A path containing a separator resolves against `cwd`. Missing PATH in a clean env → `NOT_FOUND` saying so.
- **No shell, ever, for your arguments.** On Windows a resolved `.cmd`/`.bat` (e.g. `npm.cmd`) is run through
  `cmd.exe` with batch-safe escaping identical to Rust std's rule; an argument that cannot be passed
  literally is rejected with `INVALID_ARGUMENT` before anything runs. Metacharacters (`& | % ^ $ ;` …) are
  never interpreted.
- Validation (`INVALID_ARGUMENT`, `INVALID_CWD`) happens before any process exists. Startup failures are
  thrown synchronously by `spawn()` and reject `run()`. The rules:
  - `timeoutMs`, `graceMs`: finite, ≥ 0, ≤ 4294967295; a fraction rounds up to the next millisecond; `0` means at
    once.
  - `maxOutputBytes`, `maxRssBytes`: an integer ≥ 0.
  - PTY `cols`/`rows`: integers from 1 to 32767.
  - Strings (`command`, `args`, `cwd`, `env` keys and values) must not contain NUL; an `env` key must not be empty
    or contain `=`.
- On Windows a drive-relative path (`C:dir`, relative to a per-drive current directory) is rejected:
  `INVALID_ARGUMENT` for `command`, `INVALID_CWD` for `cwd`, each saying to write the full path.
- `inheritEnv: false` passes only `env`. On Windows, Fabric also passes `SystemRoot` from the host unless `env` sets
  or removes it. On native Windows ARM64, the OS may additionally supply `PROCESSOR_ARCHITECTURE=ARM64` during
  process creation. The owner-approved C-ENV-01 amendment is limited to that name and value on native Windows
  ARM64, as observed in the [direct Win32 control](https://github.com/gustavomhss/hugr-orchestra/actions/runs/47224414629).

## 4. Output

- **The child never blocks on output.** The library always drains the pipes.
- **Single consumer.** `output` and `lines()` are two views of one consumer; the first iteration claims it,
  any second claim throws `INVALID_ARGUMENT`. Leaving the loop (break/return/throw) **detaches for good**.
- **Buffering:** while a consumer is attached, up to 16 MiB per stream waits for it; with no consumer
  (never attached, or detached) up to 1 MiB per stream is kept for a later first consumer. Anything beyond is
  dropped and counted in `droppedBytes`. A consumer that keeps up never loses data; a paused consumer can
  never block `wait()` or `stop()`.
- **Loss is reported in order.** The first item after a gap carries `lostBefore` (bytes dropped right before
  it). If the stream ends after a gap, a final empty item with `lostBefore` is yielded before the end. Text
  decoding and line assembly restart at every gap, so no character or line is stitched across it; a partial
  line cut by a gap is yielded as it was.
- **Text mode** decodes UTF-8 incrementally across chunks; invalid bytes become U+FFFD. **Bytes mode** is
  lossless. `lines()` splits on `\n` (a trailing `\r` is removed) and yields a final unterminated line at EOF;
  a line longer than 1 MiB is yielded in pieces of at most 1 MiB, each the longest prefix that ends at a UTF-8
  character boundary, every piece but the last marked `continues: true`.
- **Order:** chunks come in the order the library observed them; exact chronology between two pipes is not
  guaranteed. `mergeStderr: true` sends stderr into the stdout pipe at the OS level for a single chronological
  stream (then `stream` is always `"stdout"`).

## 5. Completion

- **`wait()`** resolves when the **root** process exits, never requires reading output, and every call returns
  the same `Exit`. Descendants may still be alive at that point.
- **`output`** ends when every holder of the pipes closed them — so it stays open while a descendant holds a
  pipe after the root exited — or when the tree is stopped.
- **`stop()`** gives the **whole tree one deadline** of `graceMs`: a graceful request first (Unix: SIGTERM to
  the tree; Windows: CTRL_BREAK where the console allows it, per GUARANTEES tier), then forced termination of
  everything still alive. It also works after `wait()` resolved (it then ends the surviving descendants and
  keeps the root's recorded `Exit`). It resolves once the tree is confirmed gone (per tier), ends `output`,
  and returns the `Exit`; calling it again after that is a no-op returning the same `Exit`.
- **`processes()`** lists the live processes that `stop()` would end, by the same membership rule (Unix: the root's
  session; Windows: the Job), collected over one short scan. Processes can start or exit during and after the scan,
  so a later `stop()` may reach a different set; for a tree that is not changing, the list is exactly what `stop()`
  reaches, and it never includes a process outside the rule. Each entry has
  `pid`, `parentPid` (the parent's pid when the parent is in the list, otherwise `null` — e.g. the root, or an orphan)
  and `name` (the executable's file name without directory: `node` on Unix, `node.exe` on Windows; `null` when the
  OS does not tell). Command-line arguments are never included (they often carry secrets). Order is unspecified.
  Once the tree is gone it returns `[]`; if the OS inventory is incomplete it rejects with `IO` instead of returning
  a partial list.
- **Scope exit:** `await using` awaits `stop()`. (Python `with` calls `stop()`; Rust `drop` force-kills the
  tree immediately without blocking — use `stop().await` for a graceful end. See §10.)

## 6. `run()`

- Resolves after the root exits **and** the output ends. Once the root exits, descendants get `graceMs` to
  close the pipes; then the remaining tree is stopped at once (that window was its grace) and the output collected
  so far is the result. A timeout
  or cancellation during that window stops the tree at once. Long-lived background processes belong in
  `spawn()`.
- **`RunResult` describes the run, not only the root.** If the deadline expires at any point before `run()`
  completes — including the window after the root exited — the result has `reason: "timeout"` and
  `success: false`, while `exitCode`/`signal` keep the root's native status. Cancellation in that window rejects
  with `ABORTED` like any cancellation after launch.
- **A resolved `run()` always carries complete output.** If a stream exceeds `maxOutputBytes`, the tree is
  stopped and `run()` rejects with `OUTPUT_LIMIT`; `error.result` holds the first `maxOutputBytes` bytes of
  each stream and the message names the stream. Raise the limit or stream with `spawn()` for more.
- Pipe mode: `input` is written, then stdin is closed; without `input` stdin is closed from the start. A child
  that exits or closes stdin before reading all `input` is normal (the result is returned, like a shell pipe).
- A non-zero exit never throws.

## 7. Exit and termination cause

- Valid combinations: `exit` → exitCode number, signal null · `signal` → Unix only, exitCode null, signal
  name · `killed` / `timeout` / `aborted` / `memory_exceeded` → the native status is still reported in exitCode/signal.
- **The cause is committed when the library acts:** if the root's exit was observed before the library sent
  any termination, the reason is `exit` or `signal`; otherwise it is the first of `killed` (stop/dispose),
  `timeout`, `aborted` or `memory_exceeded` that the library acted on. A child that handles SIGTERM and exits 0 after `stop()`
  reports `reason: "killed"`, `exitCode: 0`, `success: false`. A `stop()` after the root exited only cleans up
  descendants and never changes the recorded `Exit`.
- Windows exit codes are reported as non-negative integers (e.g. `0xC000013A` = 3221225786).

## 8. Outcome table

| Situation | `spawn()` / `Child` | `run()` |
|---|---|---|
| Invalid input, not found, not executable, bad cwd | throws `FabricError` synchronously | rejects with `FabricError` |
| `signal` already aborted | throws `ABORTED`; nothing runs | rejects `ABORTED`; nothing runs |
| Cancelled after launch | tree stopped; `wait()` resolves `reason: "aborted"` — or, if the root had already exited, keeps the root's recorded `Exit` (only descendants are stopped) | tree stopped, then rejects `ABORTED` with `error.result` |
| Timeout | tree stopped; `wait()` resolves `reason: "timeout"` — or keeps the root's recorded `Exit` if it had already exited | resolves with `reason: "timeout"`, `success: false` and the output collected (root's native status kept, §6) |
| Memory above `maxRssBytes` | tree killed at once (no grace); `wait()` resolves `reason: "memory_exceeded"` | resolves with `reason: "memory_exceeded"`, `success: false` and the output collected |
| Output above the limit | n/a (streaming has no limit; see §4 buffering) | tree stopped, then rejects `OUTPUT_LIMIT` with `error.result` |
| Non-zero exit | `wait()` resolves, `success: false` | resolves, `success: false` |
| I/O failure while reading | `output` throws `IO` | tree stopped, then rejects `IO` with `error.result` |

`run()`, `stop()` and disposal return only after the tree is stopped. `wait()` reports the root only.

## 9. stdin

- `write()` resolves when the bytes were accepted by the OS pipe or terminal (backpressure: it waits for space).
  Writes are applied in call order, never interleaved.
- `closeStdin()` (pipe children) waits for queued writes, then closes; it is idempotent. Writing after it, or
  after the child closed its end or exited, rejects with `CLOSED`, as do writes still queued at that moment.
- A pipe child spawned with `stdin: "closed"` (the default) rejects `write()` with `INVALID_ARGUMENT`
  naming the option to change.

## 10. Terminal (`pty`)

- One channel, labeled `pty`, carrying everything the terminal shows; in `run()` it lands in `stdout`,
  `stderr` is empty, and `maxOutputBytes` applies to it. `mergeStderr` does not apply.
- Default size 80 x 24; `resize()` exists only on `PtyChild`. Invalid sizes → `INVALID_ARGUMENT`;
  resize after exit → `CLOSED`.
- `write()` types into the terminal; there is no `closeStdin()` (a terminal has no separate end-of-input —
  send the program's own, e.g. `"\x04"`). Echo and newline translation are terminal behavior and are
  documented, not normalized.
- `run()` with `pty` takes no `input` (`INVALID_ARGUMENT`): the terminal has no typist, so a program that waits
  for input waits until `timeoutMs`. Use `spawn()` with `pty` to interact.

## 11. Errors and other languages (v0.2)

- Codes: `NOT_FOUND · NOT_EXECUTABLE · INVALID_CWD · INVALID_ARGUMENT · ABORTED · OUTPUT_LIMIT · CLOSED · IO`
  (`SANDBOX_UNAVAILABLE` arrives with the sandbox). Messages say what failed, the value, and the fix.
- **Python:** `run([cmd, *args], ...)`, `spawn(...)`, `aio.run` / `aio.spawn`; `timeout`/`grace` in seconds;
  `text=True`; `stdin="pipe"`; `merge_stderr`; `with`/`async with` call `stop()`. Errors: `FabricError` with
  `.code`, plus `CommandNotFoundError(FabricError, FileNotFoundError)`. Cancellation propagates natively
  (`CancelledError` / `KeyboardInterrupt`) after the tree is stopped.
- **Rust:** `Command` builder with the same options (`text(bool)`, `pty(PtySize)`, durations as `Duration`);
  `spawn()` → `PipeChild`, `spawn_pty()` → `PtyChild` (both deref to `Child`), `run().await` → `Result<RunOutput, Error>`;
  `Error` with `code()` (`ErrorCode`, `#[non_exhaustive]`) and `result()`; cancellation via `cancel_on(token)` →
  `Err(e)` with `e.code() == ErrorCode::Aborted` and the partial output in `e.result()`; `output()` and `lines()` each
  claim the single consumer; `tree_id()` → `String` exposes the same opaque tree identity;
  `processes().await` → `Vec<ProcessInfo>`. Python: `processes()` → `list[ProcessInfo]`
  (`pid`, `parent_pid`, `name`).
  **`Drop` force-kills the tree immediately and does not block**; reaping runs on a dedicated thread, not on
  the tokio runtime, so it also works after the runtime shut down (INV-16).

## Amendment WP-H (approved by the lead, 2026-10-06)

Additive; written by WP-H, approved by the lead at merge. Nothing above changes meaning. The
glossary keeps its 15 concepts: `configure` is placed under *spawn* and `backpressure` under *output*
(`scripts/surface-check/parity.txt`).

- **`configure({ addon?, supervisor? })`** (TS only). Says where the native addon and the supervisor are.
  - Call it before the first `run()` or `spawn()` of the JS environment; it loads the addon at once. Afterwards it
    throws `INVALID_ARGUMENT`. So does a value that is not a non-empty string, a different `addon` once one is loaded,
    and a different `supervisor` once this process started a supervisor (one supervisor serves every JS environment of
    a process; the same path again is fine).
  - The addon loads lazily: at the first `configure()`, `run()` or `spawn()`, never at `require`. Its path, in order:
    `configure({ addon })`; `HUGR_FABRIC_ADDON` as `process.env` holds it; the installed platform package; this
    checkout's Cargo build, only when no path was given at all (no `configure()` path, no variable).
  - The supervisor, in order: `configure({ supervisor })`; `HUGR_FABRIC_SUPERVISOR` as `process.env` holds it; the
    supervisor shipped beside the addon when the binding resolved an installed native platform package. That
    package path is a process-wide default: a later Worker cannot overwrite explicit configuration or replace
    a selection already used to start a supervisor. An
    explicit or extracted addon path does not gain that automatic package default. Without that resolved package,
    Unix considers the module directory only when it and the binary belong to the user or root and are writable
    by neither group nor others; Windows drops that implicit candidate. Next come the executable directory as
    started and then its canonical directory (a symlinked install).
  - Rust: `HUGR_FABRIC_SUPERVISOR` is read from the C environment, followed by the trusted Unix module and executable
    candidates above. The Rust client does not resolve npm packages; the TS binding supplies that package path.
- **`inheritEnv: true` inherits the environment the language sees.** In TS that is `process.env` at the call, on Node,
  Bun and Deno alike (Bun's `process.env` writes reach no C environment). `env` is merged over it; on Windows names
  compare ignoring case, so one spelling of each variable reaches the child (`Path` or `PATH`, never both: `env`'s
  spelling wins). Section 3 defines the separate `inheritEnv: false` contract.
- **`backpressure: true`** (`spawn()` with pipes; Rust `Command::backpressure(true)`; ignored by `run()` and by a
  terminal). While a consumer is attached and 16 MiB of a stream wait for it, the library stops reading that stream:
  the pipe fills and the child blocks on its writes. Nothing is dropped, no `lostBefore` appears. With no consumer
  attached the §4 budget applies (1 MiB kept, the rest dropped and counted). `wait()` and `stop()` never wait for the
  consumer: `stop()` ends the tree as always, and detaching, `stop()` or the end of the tree lets the readers go.
- **One pull hands over every queued item.** The TS iteration of `output` / `lines()` is unchanged (one item per step),
  but each round trip to the addon takes everything queued by then, so a burst costs one round trip, not one per chunk.
- **A JS environment that ends stops its own trees.** When a `Worker` (or any JS environment) that started children
  through `run()` or `spawn()` is torn down, it requests forced stops without user grace and waits for those stops
  against one aggregate 5 s bound. Other environments' trees are unaffected. An error or expiration of that bound
  is not proof that every OS process was reaped. The garbage collector still never kills a child (§5).

## Amendment WP8b (approved by the lead, 2026-10-07)

Additive; written by WP8b, for the lead to approve at merge. Nothing above changes meaning. The glossary keeps its 15
concepts: `windowsVerbatimArgs` is placed under *spawn* (`scripts/surface-check/parity.txt`), because it says how the
program is started, not what it receives.

- **`windowsVerbatimArgs?: string`** (`CommonOptions`, so `run()` and `spawn()`, pipes and terminals; Rust
  `Command::windows_verbatim_args(tail)`). For a Windows program that parses its own command line, such as `cmd.exe`:
  the child's command line is `command` in double quotes (the same `argv[0]` as without the option), then, unless the
  text is empty, a space and the text **unchanged**: no quoting, no escaping (Rust std's `CommandExt::raw_arg`).
  - **Still no shell.** The library never adds `cmd.exe` or any flag. Which file runs is decided only by `command`,
    resolved as in §3; to run a command line through cmd.exe the caller names `cmd.exe` itself, e.g.
    `run("cmd.exe", [], { windowsVerbatimArgs: '/d /s /c "echo a&echo b"' })`. What cmd.exe then does with `&`, `|`,
    `%` and quotes is cmd.exe's own parsing of a line the caller wrote.
  - **`INVALID_ARGUMENT`, before anything runs:**
    - on any system but Windows. A Unix child gets a list of arguments, not a command line, and ignoring the option
      would start the program without the arguments the caller wrote. Failing names the mistake at once; a portable
      caller sets the option only where `process.platform === "win32"`;
    - together with a non-empty `args`: the text is the whole command line after the program;
    - when the text contains NUL (the text itself is never shown in the message);
    - when `command` resolves to a `.cmd`/`.bat` (by its last component, ignoring case and trailing dots and spaces).
      Windows would run a batch file through cmd.exe with the caller's text unescaped, so the caller names cmd.exe and
      writes the batch file into the text. Without the option, §3's batch-safe rule is unchanged.
  - The supervisor checks the same three Windows rules again (protocol v2, `docs/protocol.md`).
- **Proof.** `conformance/scenarios/C-SPAWN-02.verbatim.json` (Windows: `cmd.exe /d /s /c "echo a&echo b"` prints two
  lines; a fixture receives `"a b" c\"d %PATH% x&y` as four arguments; each refusal) and
  `C-SPAWN-02.verbatim-unix.json` (Linux, macOS: refused). The C-SPAWN-02 item covers it: arguments arrive as the
  caller wrote them, here as a command line, and the library interprets no metacharacter.

## Amendment: native tree identity (lead-approved, 2026-11-11)

`Child.treeId` (Rust `Child::tree_id()`) is an opaque, host-local identity available for both pipe and PTY children.
It renders the existing supervisor generation and tree id as decimal u64 strings separated by `:`, preserving
every digit without JavaScript number conversion. Consumers treat the complete string as opaque. It is unique
within one native host process across supervisor generations, not across host restarts.

Reading it performs no I/O and changes no output, stdin or lifecycle state. It remains stable after root exit
and after stop. It is not a PID, authorization or control token, and the supervisor generation does not confirm
current membership, paths or dirty state for an action. This adds no wire-protocol version or message change.
The integration contract is Orchestra `docs/specs/activity/NATIVE-IDENTITY.md`.

`Child.observeProcesses()` (Rust `Child::observe_processes()`) uses the same membership source while
running the scan outside the supervisor's control loop. A supervisor that omits the capability
returns an unsupported observation error from the client unless it already knows the stopped tree
is gone. One observation per generation can be awaiting a reply. An observation deadline returns IO to the reader,
keeps the generation running and holds that one admission slot until the reply is validated. Regular
control requests retain their existing deadlines. An empty response is a sample and can be refreshed.
The worker refuses observations above 256 members. Linux requires a private descriptor table for its
worker. Windows holds verified process handles while collecting metadata and keeps the Job handle on
the control owner.

`observeTree` optionally returns the complete sum of macOS per-process physical footprints, with an opaque identity of the measured members. The metric and identity are absent when unavailable; the members remain independently useful. This is not RSS or PSS.

### Selective process control

On a supervisor advertising selective control (currently Windows), `Child.controlMembers()` returns canonical
`pid:birth` identity tokens from its own tree. `Child.stopSelected(tokens)` accepts 1 to 256 tokens and returns a
positional `"exited"` or `"unknown"` for each. Rust exposes `ControlMember` and `SelectiveStopOutcome` through
`Child::control_members` and `Child::stop_selected`. Exited means the pinned process was observed exited. Unknown
means exit was not confirmed and the request may still take effect; reconcile by observation and do not retry
automatically. A receipt timeout likewise leaves the effect unknown. The supervisor issues the whole batch before
checking handles with zero wait on the owner loop, preserving responsiveness to other requests. Successful
termination requests receive a shared 100 ms observation window, sampled every 10 ms without blocking the owner
loop. Only a signalled pinned handle confirms exit; a failed request, failed observation, or elapsed window remains
unknown. The supervisor holds at most 1,024 selective-stop process handles across pending receipts and rejects an
over-cap request before pinning or terminating any member.


## Amendment: preclaimed pipe output (lead decision, 2026-12-30)

An additive operation under the existing *spawn* concept, for a host that must reserve its consumer before
native readers begin: Rust `Command::spawn_with_output()` returns `(PipeChild, Output)`; TypeScript
`await spawnWithOutput(command, args?, options?)` returns `{ child, output }`. A terminal is refused before
spawning; the Rust operation selects binary data and backpressure regardless of those builder values; the
TypeScript operation allows only omitted or `text: false` and omitted or `backpressure: true`. All other
ordinary pipe spawn options and validation continue to apply.

Both readers start with the same single output consumer already claimed and backpressure enabled. The caller
may delay its first read: while the consumer remains attached and the tree is live, each stream holds its
existing attached budget (16 MiB) and applies backpressure as in WP-H. Neither ordinary `child.output` nor
`child.lines()` may claim the output a second time. The returned JS iterator detaches even when returned before
its first read. Stop, abort, detach and tree end retain their existing release and drain rules; any loss in
those states is still counted and reported. This operation is not a promise of complete output after such a
release or a replacement for `run()`'s independent collection limit.

A missing native capability is rejected before any child starts; the JS binding never substitutes ordinary
`spawn`. The wrapper commits the native reservation only when it holds both public handles; failed handoff
rolls back the whole tree and rejects. A completed child has the ordinary ownership and teardown behavior.
