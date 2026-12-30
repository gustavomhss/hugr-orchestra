//! Messages between the hugr-fabric host and `hugr-fabric-supervisor` (`docs/protocol.md`, ADR-0005).
//!
//! Frozen in W00: the message types and the codec, which is the byte layout of `docs/protocol.md`.
//! Strings that come from the OS (argv, env, paths) travel as bytes: raw on Unix, WTF-8 on Windows.

mod codec;

pub use codec::{decode, encode};

/// Protocol version, sent in `Ready`. The host refuses a supervisor with another version.
pub const VERSION: u32 = 2;
/// Largest frame (length prefix excluded). A bigger or malformed frame ends the connection.
pub const MAX_FRAME: usize = 1 << 20;

/// `Ready.info` bit: the host is watched by an event (pidfd on Linux, kqueue on macOS, a process handle on Windows),
/// not by `getppid` polling.
pub const INFO_PIDFD_HOST: u32 = 1;
/// `Ready.info` bit: session members are signalled through pidfds (Linux) instead of `kill`.
pub const INFO_PIDFD_MEMBERS: u32 = 2;
/// `Ready.info` bit: membership observations are supported outside the control loop.
pub const INFO_OBSERVE: u32 = 4;
/// `Ready.info` bit: macOS tree footprint observations are supported.
pub const INFO_FOOTPRINT: u32 = 8;
/// `Ready.info` bit: selective stop by verified process birth identity is supported.
pub const INFO_SELECTIVE_STOP: u32 = 16;
/// `Ready.info` bit: verified member suspension and resumption are supported.
pub const INFO_MEMBER_FREEZE: u32 = 32;
/// Supervisor supports bounded selective stop batches.
pub const INFO_STOP_BATCH: u32 = 64;

/// Result of freezing or resuming a verified member.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum FreezeOutcome {
    /// The requested state was confirmed for the isolated member.
    Changed,
    /// No change was attempted.
    Refused,
    /// The supervisor could not confirm the result.
    Unknown,
}

/// Observed state after a selective termination request.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum SelectiveStopOutcome {
    /// The pinned process handle was observed signalled.
    Exited,
    /// Exit was not confirmed; the request may still take effect.
    Unknown,
}

/// A process identity used by selective stop.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ControlMember {
    /// Process number within the supervisor-owned tree.
    pub pid: u32,
    /// Process creation identity used to reject a recycled process number.
    pub birth: u64,
}

/// A selected member and its supervisor-owned tree.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct ControlBatchTarget {
    /// Supervisor-owned tree identifier.
    pub id: u64,
    /// Process identity to stop.
    pub member: ControlMember,
}

/// What a child gets on stdin or stderr (stdout is always a pipe).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Slot {
    /// stdin only: end of input at once (the null device, opened for reading by the supervisor: Unix
    /// `/dev/null`, Windows `NUL`).
    Null,
    /// A pipe end sent with the frame (Unix SCM_RIGHTS; Windows a handle value in `Spawn::handles`).
    Pipe,
    /// stderr only: the same pipe as stdout.
    Merge,
}

/// Start one tree.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Spawn {
    /// Request id, echoed by the reply.
    pub req: u64,
    /// Absolute path of the file to execute.
    pub program: Vec<u8>,
    /// `argv[0]` as the user wrote it, then the arguments.
    pub argv: Vec<Vec<u8>>,
    /// The complete environment.
    pub env: Vec<(Vec<u8>, Vec<u8>)>,
    /// Absolute working directory.
    pub cwd: Vec<u8>,
    /// Terminal size (cols, rows) for a PTY root; the stdio slots are then ignored.
    pub pty: Option<(u16, u16)>,
    /// stdin: `Null` or `Pipe`.
    pub stdin: Slot,
    /// stderr: `Pipe` or `Merge`.
    pub stderr: Slot,
    /// This tree's grace, used when the host dies.
    pub grace_ms: u32,
    /// Windows: handle values valid in the supervisor for stdin/stdout/stderr (0 = none). Unix: all 0.
    pub handles: [u64; 3],
    /// Windows only (v2, amendment WP8b): the command-line tail written after the quoted `argv[0]`, unchanged.
    /// `argv` then holds `argv[0]` alone. The supervisor refuses it on Unix and for a `.cmd`/`.bat` program.
    pub verbatim: Option<Vec<u8>>,
}

/// How a root process ended.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Exit {
    /// Exit code (Windows: the full 32-bit value).
    Code(u32),
    /// Unix signal number.
    Signal(i32),
}

/// Why a spawn failed.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum FailCode {
    /// The program does not exist.
    NotFound,
    /// The program cannot be executed.
    NotExecutable,
    /// The working directory is unusable.
    BadCwd,
    /// The request is invalid (e.g. a batch-file argument that cannot be passed safely).
    Invalid,
    /// Any other OS failure.
    Io,
}

/// Result of a request that has no data reply.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Ack {
    /// Done.
    Ok,
    /// Unknown or released tree id.
    Unknown,
    /// The operation failed (e.g. an incomplete process inventory).
    Error,
    /// The terminal is closed (resize after root exit).
    Closed,
}

/// One live process of a tree (reply to `List`).
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProcEntry {
    /// Process id.
    pub pid: u32,
    /// Parent pid when the parent is in the same list.
    pub ppid: Option<u32>,
    /// Executable file name without directory, converted lossily to UTF-8 on every OS.
    pub name: Option<String>,
}

/// Every message. Requests carry `req`, echoed by their reply; tree ids are unique for the life of
/// one supervisor (the host adds the supervisor generation).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Msg {
    /// host → supervisor: start a tree. Reply: `Spawned` or `SpawnFailed`.
    Spawn(Spawn),
    /// host → supervisor: a held Unix PTY root may exec (the host reader runs). Reply: `Ack`
    /// (`Ok` once exec succeeded) or `SpawnFailed`.
    Go {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
    },
    /// host → supervisor: end the whole tree with one deadline (`grace_ms` 0 = forced now).
    /// Reply: `Stopped`, only once the tree is gone.
    Stop {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// Grace before forced termination.
        grace_ms: u32,
    },
    /// host → supervisor: resize the terminal. Reply: `Ack`.
    Resize {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// Columns.
        cols: u16,
        /// Rows.
        rows: u16,
    },
    /// host → supervisor: list the live processes `Stop` would reach. Reply: `Processes` or `Ack`.
    List {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
    },
    /// host → supervisor: independently sample membership. Reply: `Processes` or `Ack`.
    Observe {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
    },
    /// host → supervisor: independently sample membership and optional physical footprint.
    ObserveFootprint {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
    },
    /// host → supervisor: list verified process identities for selective stop.
    ControlList {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
    },
    /// host → supervisor: stop exactly the supplied process identities.
    ControlStop {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// Exact member identities selected for termination.
        members: Vec<ControlMember>,
    },
    /// host → supervisor: stop a bounded, ordered batch of process identities.
    ControlStopBatch {
        /// Request id.
        req: u64,
        /// Nonempty, unique process identities, at most 64.
        targets: Vec<ControlBatchTarget>,
    },
    /// host → supervisor: suspend or resume exactly one process identity.
    ControlFreeze {
        /// Correlates the result with this request.
        req: u64,
        /// The supervisor-owned tree identifier.
        id: u64,
        /// The selected live member and its birth token.
        member: ControlMember,
        /// True adds the supervisor pause. False removes its own pause.
        paused: bool,
    },
    /// host → supervisor: the host dropped its handle; cleanup duty stays. Reply: `Ack`.
    Release {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
    },
    /// supervisor → host, once, first: ready to serve.
    Ready {
        /// `VERSION` of the supervisor.
        version: u32,
        /// Supervisor pid.
        pid: u32,
        /// `INFO_*` bits.
        info: u32,
    },
    /// supervisor → host: the tree started.
    Spawned {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// Root pid.
        pid: u32,
        /// Terminal ends. Windows: [output read, input write] handle values in the supervisor. Unix: [1, 0]
        /// when the master travels with this frame, else [0, 0].
        pty_ends: [u64; 2],
    },
    /// supervisor → host: the tree did not start; nothing is left running.
    SpawnFailed {
        /// Request id.
        req: u64,
        /// Why.
        code: FailCode,
        /// OS error number (0 if none).
        errno: i32,
        /// Detail for the error message.
        msg: String,
    },
    /// supervisor → host, unsolicited: the root exited (descendants may live on).
    Exited {
        /// Tree id.
        id: u64,
        /// How it ended.
        exit: Exit,
    },
    /// supervisor → host: the tree is gone.
    Stopped {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
    },
    /// supervisor → host: reply to `List` (empty once the tree is gone).
    Processes {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// The live processes, in no particular order.
        list: Vec<ProcEntry>,
    },
    /// supervisor → host: observed membership and optional sum of macOS process footprints.
    ObservedTree {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// Live members.
        list: Vec<ProcEntry>,
        /// Complete sum, or unavailable.
        footprint: Option<u64>,
        /// Opaque stable identity for the measured members.
        identity: Option<String>,
    },
    /// supervisor → host: process identities eligible for selective stop.
    ControlMembers {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// Verified members of the tree at the time of the inventory.
        members: Vec<ControlMember>,
    },
    /// supervisor → host: per-member termination outcome.
    ControlResults {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// One outcome per selected member, ordered as in the request.
        outcomes: Vec<SelectiveStopOutcome>,
    },
    /// supervisor → host: ordered results, or an empty list for refusal before effects.
    ControlStopBatchResults {
        /// Request id.
        req: u64,
        /// One outcome per target in request order, or empty on refusal.
        outcomes: Vec<SelectiveStopOutcome>,
    },
    /// supervisor → host: outcome of a member freeze request.
    ControlFreezeResult {
        /// The corresponding request identifier.
        req: u64,
        /// The supervisor-owned tree identifier.
        id: u64,
        /// The native result for the selected member.
        outcome: FreezeOutcome,
    },
    /// supervisor → host: reply without data.
    Ack {
        /// Request id.
        req: u64,
        /// Tree id.
        id: u64,
        /// Result.
        result: Ack,
    },
}

/// A frame that cannot be encoded or decoded. The receiver treats it like the peer's death.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ProtoError(pub String);

impl std::fmt::Display for ProtoError {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        write!(f, "protocol error: {}", self.0)
    }
}

impl std::error::Error for ProtoError {}
