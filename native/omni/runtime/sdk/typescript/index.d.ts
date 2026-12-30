export interface ProgramOptions {
  cwd?: string;
  env?: Readonly<Record<string, string | null>>;
  inheritEnv?: boolean;
  maxRssBytes?: number;
}

export interface CaptureOptions {
  input?: string | Uint8Array;
  timeoutMs?: number;
  graceMs?: number;
  signal?: AbortSignal;
  text?: boolean;
  maxOutputBytes?: number;
}

export interface RunOptions extends ProgramOptions, CaptureOptions {
  mergeStderr?: boolean;
}

export interface Stage extends ProgramOptions {
  command: string;
  args?: readonly string[];
}

export interface Exit {
  exitCode: number | null;
  signal: string | null;
  reason: "exit" | "signal" | "killed" | "timeout" | "aborted" | "memory_exceeded";
  success: boolean;
  memoryLimit: {
    treeId: string;
    rssBytes: bigint;
    limitBytes: bigint;
    sampledAt: bigint;
  } | null;
}

export interface RunResult<D = string | Uint8Array> extends Exit {
  stdout: D;
  stderr: D;
}

export type Cleanup = "unknown" | "pending" | "confirmed" | "failed" | "not_applicable";

export interface PipelineResult<D = string | Uint8Array> {
  success: boolean;
  reason: "unknown" | "success" | "failure" | "timeout" | "cancelled" | "memory_exceeded";
  stdout: D | null;
  integrity: "unknown" | "complete" | "partial";
  cleanup: Cleanup;
  stages: readonly {
    execution: string | null;
    launch: "unknown" | "started" | "not_started";
    cleanup: Cleanup;
    exit: Exit | null;
    stderr: D | null;
    lostBefore: bigint | null;
    error: FabricError | null;
  }[];
}

export type ErrorCode = "NOT_FOUND" | "NOT_EXECUTABLE" | "INVALID_CWD" | "INVALID_ARGUMENT"
  | "ABORTED" | "OUTPUT_LIMIT" | "CLOSED" | "IO" | "ACCESS_DENIED" | "BINDING_REQUIRED"
  | "CONFLICT" | "STALE_STATE" | "UNSUPPORTED" | "UNAVAILABLE" | "INCOMPATIBLE"
  | "INCOMPATIBLE_ABI" | "INVALID_REFERENCE" | "WRONG_TYPE" | "INSUFFICIENT_SPACE"
  | "CONTEXT_CLOSED" | "BUSY" | "DOMAIN_ERROR" | "BRIDGE_FAILURE";

export class FabricError extends Error {
  readonly code: ErrorCode;
  readonly result?: RunResult | PipelineResult;
  constructor(code: ErrorCode, message: string, result?: RunResult | PipelineResult, cause?: unknown);
}

export function run(command: string, args?: readonly string[], options?: RunOptions & { text?: true }): Promise<RunResult<string>>;
export function run(command: string, args: readonly string[] | undefined, options: RunOptions & { text: false }): Promise<RunResult<Uint8Array>>;
export function run(command: string, args?: readonly string[], options?: RunOptions): Promise<RunResult>;
export function pipe(stages: readonly Stage[], options?: CaptureOptions & { text?: true }): Promise<PipelineResult<string>>;
export function pipe(stages: readonly Stage[], options: CaptureOptions & { text: false }): Promise<PipelineResult<Uint8Array>>;
export function pipe(stages: readonly Stage[], options?: CaptureOptions): Promise<PipelineResult>;

export interface SpawnOptions extends ProgramOptions {
  timeoutMs?: number;
  graceMs?: number;
  signal?: AbortSignal;
  text?: boolean;
  mergeStderr?: boolean;
  backpressure?: boolean;
  stdin?: "pipe" | "null";
  pty?: true | { cols?: number; rows?: number };
}
export type Stream = "stdout" | "stderr" | "pty";
export interface Child<D> {
  chunks(): AsyncIterable<{ stream: Stream; data: D; lostBefore?: bigint }>;
  lines(): AsyncIterable<{ stream: Stream; text: string; lostBefore?: bigint; continues: boolean }>;
  wait(): Promise<Exit>;
  write(data: string | Uint8Array): Promise<void>;
  stop(options?: { graceMs?: number }): Promise<Exit>;
  dispose(): Promise<void>;
  [Symbol.asyncDispose](): Promise<void>;
}
export interface PipeChild<D> extends Child<D> {
  closeStdin(): Promise<void>;
}
export interface PtyChild<D> extends Child<D> {
  resize(cols: number, rows: number): void;
}
export type SpawnData<O extends SpawnOptions> = O extends { text: false } ? Uint8Array :
  false extends O["text"] ? Uint8Array | string : string;
export function spawn<O extends SpawnOptions = {}>(
  command: string, args?: readonly string[], options?: O,
): O extends { pty: NonNullable<SpawnOptions["pty"]> } ? PtyChild<SpawnData<O>> : PipeChild<SpawnData<O>>;

export interface Receipt {
  outcome: "unknown" | "success" | "failure" | "cancelled" | "timeout" | "output_limit";
  live: boolean;
  status: "outstanding" | "prevented" | "cleaned";
  obligation: bigint;
  owner: bigint;
  started: boolean | null;
  cancelled: boolean;
  timedOut: boolean;
  exitCode: number | null;
}
export interface Observer {
  status(): Promise<Receipt | null>;
  stop(): Promise<boolean>;
  close(): Promise<void>;
}
/** Only for a child launched with dedicated host-provisioned stdin and stdout. */
export function connectChild(target: { origin: string; key: string; connection: bigint }): Promise<Observer>;

export interface Observation {
  read: "unknown" | "observed" | "wait_expired" | "condition_unreachable" | "unavailable";
  gap: boolean;
  request: {
    origin: string;
    key: string;
    session: string;
    mission: string | null;
    state: "unknown" | "queued" | "active" | "not_started" | "finished";
    reason: string | null;
    services: readonly ServiceInstance[] | null;
    result: PipelineResult["reason"];
    target: string | null;
    execution: string | null;
    cancelRequested: boolean | null;
    cleanup: Cleanup;
    exit: Exit | null;
    capture: RunResult | PipelineResult | null;
  } | null;
}
export interface ManagedOptions {
  priority?: "default" | "interactive" | "background";
  waitMs?: number;
}
export interface Session {
  readonly origin: string;
  readonly id: string;
  readonly name: string;
  readonly mission: string | null;
  readonly version: string;
  run(key: string, command: string, args?: readonly string[], options?: RunOptions & ManagedOptions): Promise<Observation>;
  pipe(key: string, stages: readonly Stage[], options?: CaptureOptions & ManagedOptions): Promise<Observation>;
  end(): Promise<Cleanup>;
}
export interface Origin {
  readonly origin: string;
  createMission(name: string, options?: { slots?: number; reserved?: number }): Promise<{ id: string; name: string }>;
  completeMission(id: string): Promise<void>;
  cancelMission(id: string): Promise<Cleanup>;
  createSession(name: string, mission?: string): Promise<Session>;
  status(key: string, options?: { until?: "started" | "final" | "cleaned"; waitMs?: number; signal?: AbortSignal }): Promise<Observation>;
  cancel(key: string): Promise<Observation>;
  close(): void;
}
export function connect(origin: string, options?: { queryOnly?: boolean; signal?: AbortSignal }): Promise<Origin>;

export interface Endpoint { instance: string; participant: string; connection: string }
export interface Control {
  target: string;
  execution: string;
  terminal: string;
  version?: string;
  holder?: Endpoint;
  returnTo?: Endpoint;
  actions: number;
}
export type OutputSource = { target: string; execution: string } & (
  | { stream: "stdout" | "stderr"; terminal?: never }
  | { stream: "pty"; terminal: string }
);
export interface Attention { notice: string; pending: boolean; prompt?: string; decision?: string }
export interface Session {
  terminal(key: string, command: string, args?: readonly string[],
    options?: ProgramOptions & { cols?: number; rows?: number; signal?: AbortSignal }): Promise<Observation>;
}
export interface Origin {
  terminal(key: string, options?: { signal?: AbortSignal }): Promise<{control: Control | null; attention: Attention | null; gap: boolean}>;
  take(state: Control, notice?: string): Promise<Control>;
  transfer(state: Control, recipient: Endpoint, notice?: string): Promise<Control>;
  ask(state: Control, notice: string, prompt?: string): Promise<Attention>;
  resolve(state: Control, notice: string, decision?: string): Promise<Attention>;
  write(state: Control, data: string | Uint8Array, notice?: string): Promise<void>;
  output(source: OutputSource, options?: {after?: Uint8Array; signal?: AbortSignal}):
    AsyncIterable<{stream: Stream; data: Uint8Array; position: Uint8Array; lostBefore?: bigint}>;
}

export type Check = {kind: "http"; criterion: string; status?: number}
  | {kind: "tcp"} | {kind: "file"; criterion: string}
  | {kind: "output"; criterion: string | Uint8Array; stream?: "stdout" | "stderr"};
export interface ServiceDefinition {
  name: string;
  command: string;
  args?: readonly string[];
  cwd?: string;
  env?: Readonly<Record<string, string>>;
  ready?: Check;
  health?: Check;
  dependencies?: readonly string[];
  port?: { number?: number; env?: string; http?: boolean };
  restarts?: number;
}
export interface ServiceInstance {
  origin: string;
  session: string;
  name: string;
  target: string;
  execution: string;
  reused?: boolean;
  address?: string;
  ready?: boolean;
  healthy?: boolean;
}
export interface Session {
  up(key: string, services: readonly ServiceDefinition[],
    options?: { waitMs?: number; timeoutMs?: number; signal?: AbortSignal }): Promise<Observation>;
  stopService(service: ServiceInstance): Promise<Cleanup>;
}
