// The launch profile is deliberately not a general shell, host path adapter, or arbitrary test runner.
import { readFileSync, realpathSync, statSync, readlinkSync, existsSync } from "node:fs"
import { randomUUID } from "node:crypto"
import { types } from "node:util"
import { Effect, Stream } from "effect"
import { ChildProcess } from "effect/unstable/process"
import type { ChildProcessSpawner } from "effect/unstable/process/ChildProcessSpawner"
import { AppProcess } from "../../process"
import { OmniAdoption } from "../../omni-adoption"
import { type Materialization, maxImageBytes, sha256 } from "./verification-custody-image"

export type Pins = { readonly python3: string; readonly bwrap: string; readonly git: string }
const pinKeys = ["python3", "bwrap", "git"] as const
/** Host-owned exact data only. A missing digest is never an unpinned runtime. */
export function normalizePins(value: unknown): Pins | undefined {
  if (typeof value !== "object" || value === null || types.isProxy(value) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(value))) return
  const fields = Object.getOwnPropertyDescriptors(value)
  if (Reflect.ownKeys(fields).length !== pinKeys.length ||
      pinKeys.some((key) => !Object.hasOwn(fields, key) || !Object.hasOwn(fields[key]!, "value") ||
        !fields[key]!.enumerable || typeof fields[key]!.value !== "string" ||
        !/^[a-f0-9]{64}$/.test(fields[key]!.value))) return
  return Object.freeze({ python3: fields.python3!.value, bwrap: fields.bwrap!.value, git: fields.git!.value })
}
const executables = { python3: "/usr/bin/python3", bwrap: "/usr/bin/bwrap", git: "/usr/bin/git" } as const
const ns = ["pid", "mnt", "net", "ipc", "uts", "user"] as const
type Namespace = typeof ns[number]
const hostNamespaces = () => Object.fromEntries(ns.map((n) => [n, Number(readlinkSync("/proc/self/ns/" + n).match(/\[(\d+)\]$/)?.[1])])) as Record<Namespace, number>
// The root-owned mounted OS, loader, libraries and Python stdlib are the trusted platform TCB.
// Their entire closure is NOT independently digest-pinned by this narrow runtime.
const trustedPath = (file: string) => {
  const resolved = realpathSync(file)
  if (!resolved.startsWith("/usr/")) throw new Error("unsupported system runtime")
  for (let p = resolved; p !== "/"; p = p.slice(0, p.lastIndexOf("/")) || "/") {
    const st = statSync(p)
    if (st.uid !== 0 || st.mode & 0o022) throw new Error("untrusted system runtime")
  }
  return resolved
}
const trustedExecutable = (file: string, pin: string) => {
  const resolved = trustedPath(file)
  if (!/^[a-f0-9]{64}$/.test(pin) || !statSync(resolved).isFile() || sha256(readFileSync(resolved)) !== pin)
    throw new Error("runtime pin")
  return resolved
}
const env = Object.freeze({ LC_ALL: "C.UTF-8", PATH: "/nonexistent", HOME: "/scratch", TMPDIR: "/scratch", PWD: "/candidate",
  PYTHONPATH: "/trusted", PYTHONSAFEPATH: "1", PYTHONNOUSERSITE: "1", PYTHONDONTWRITEBYTECODE: "1",
  GIT_OPTIONAL_LOCKS: "0", GIT_CONFIG_NOSYSTEM: "1", GIT_CONFIG_GLOBAL: "/dev/null", GIT_TERMINAL_PROMPT: "0",
  GIT_NO_REPLACE_OBJECTS: "1", GIT_ATTR_NOSYSTEM: "1" })
const common = ["--no-pager", "--no-optional-locks", "--literal-pathspecs",
  "-c", "core.fsmonitor=false", "-c", "core.quotepath=true", "-c", "core.untrackedCache=false",
  "-c", "status.renames=false", "-c", "diff.renames=false", "-c", "submodule.recurse=false"] as const
export const gitArgs = (step: "status" | "diff", head: string) => step === "status"
  ? [...common, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none", "--no-renames", "--"]
  : [...common, "diff", "--raw", "-z", "--patch", "--binary", "--full-index", "--no-abbrev",
      "--no-renames", "--no-ext-diff", "--no-textconv", "--ignore-submodules=none", head, "--"]

// Trusted code is constant, independent of candidate content. The candidate is parsed as data only.
// No shell or provider-specified executable is invoked.
export const diagnosticPhases = [
  "image-admission", "image-duplicate", "runtime-pin", "manifest", "payload", "spawn-or-timeout", "capture-limit", "host-join",
  "bootstrap-input", "bootstrap-fd", "bootstrap-memfd", "bootstrap-seccomp", "bootstrap-exec",
  "bwrap-namespace", "bwrap-remount", "bwrap-mount", "bwrap-args", "bwrap-exec", "bwrap-setup", "interpreter-start",
  "probe-identity", "probe-capability", "probe-env", "probe-fd", "probe-manifest", "probe-file-set", "probe-file-ro",
  "probe-file-bytes", "probe-mount-ro", "probe-write-existing", "probe-write-existing-opened", "probe-write-existing-changed",
  "probe-write-create", "probe-write-create-opened", "probe-write-create-appeared", "probe-write-denied", "probe-network", "probe-scratch", "probe-namespaces",
  "oracle-import", "monitor-framing", "monitor-identity", "monitor-join", "monitor-namespace", "oracle-report", "git-exit", "git-exit-ambiguous", "git-status",
] as const
export type DiagnosticPhase = typeof diagnosticPhases[number]
export type DiagnosticSink = (phase: DiagnosticPhase) => void
/** Diagnostic only. Recognize known, bounded categories; never publish raw stderr, exceptions, paths or values. */
export const classifyLaunchFailure = (stderr: string): DiagnosticPhase => {
  const lines = stderr.slice(0, 256 * 1024).split("\n")
  for (const line of lines) {
    const marker = /^CUSTODY_FAIL:([a-z-]+)$/.exec(line)?.[1]
    if (marker && diagnosticPhases.includes(marker as DiagnosticPhase)) return marker as DiagnosticPhase
  }
  const bwrap = lines.filter((line) => /^bwrap:/.test(line)).join("\n")
  if (bwrap) {
    if (/namespace|userns|uid map|gid map/i.test(bwrap)) return "bwrap-namespace"
    if (/remount/i.test(bwrap)) return "bwrap-remount"
    if (/mount|bind|pivot_root/i.test(bwrap)) return "bwrap-mount"
    if (/argument|option|--args|--perms/i.test(bwrap)) return "bwrap-args"
    if (/exec|executable/i.test(bwrap)) return "bwrap-exec"
    return "bwrap-setup"
  }
  if (lines.some((line) => /(?:ImportError|ModuleNotFoundError|Fatal Python error|error while loading shared libraries)/.test(line)))
    return "interpreter-start"
  return "monitor-framing"
}
const emit = (sink: DiagnosticSink | undefined, phase: DiagnosticPhase): undefined => {
  // Private host/test hook only; a diagnostic callback cannot grant authority or change refusal.
  try { sink?.(phase) } catch { /* ignore diagnostic consumer failure */ }
  return undefined
}

const probe = String.raw`import base64, errno, hashlib, json, os, socket, sys
phase = 'probe-identity'
def verify():
    try:
        _verify()
    except BaseException:
        print('CUSTODY_FAIL:'+phase,file=sys.stderr,flush=True)
        raise SystemExit(70)
def _verify():
    global phase
    phase = 'probe-identity'
    assert os.getpid() == 1 and sys.version_info >= (3, 11)
    assert os.getcwd() == '/candidate' and os.environ.get('PWD') == '/candidate'
    assert not any(os.isatty(n) for n in (0,1,2))
    phase = 'probe-capability'
    proc_status = dict((key.strip(), value.strip()) for key,value in (line.split(':',1) for line in open('/proc/self/status') if ':' in line))
    assert int(proc_status['CapEff'],16) == 0 and int(proc_status['CapPrm'],16) == 0
    assert proc_status['NoNewPrivs'] == '1' and proc_status['Seccomp'] == '2'
    phase = 'probe-env'
    assert set(os.environ) == set(json.loads(os.environ['ORCHESTRA_EXPECT_ENV']))
    assert not os.environ.get('HTTP_PROXY') and not os.environ.get('GH_TOKEN')
    phase = 'probe-fd'
    for fd in os.listdir('/proc/self/fd'):
        if int(fd) > 2:
            try: os.fstat(int(fd))
            except OSError as ex: assert ex.errno == errno.EBADF
            else: raise RuntimeError('unexpected handle')
    phase = 'probe-manifest'
    manifest = open('/trusted/manifest.json','rb').read()
    assert hashlib.sha256(manifest).hexdigest() == os.environ['ORCHESTRA_IMAGE']
    entries = json.loads(manifest)
    phase = 'probe-file-set'
    actual = []
    for folder, dirs, files in os.walk('/candidate', followlinks=False):
        for name in files:
            p = os.path.join(folder,name)
            assert not os.path.islink(p)
            actual.append(p[len('/candidate/'):])
    assert sorted(actual) == sorted(p for p,_ in entries)
    for relative, encoded in entries:
        p = '/candidate/' + relative
        phase = 'probe-file-ro'
        assert os.statvfs(p).f_flag & os.ST_RDONLY
        phase = 'probe-file-bytes'
        assert open(p,'rb').read() == base64.b64decode(encoded, validate=True)
    phase = 'probe-mount-ro'
    assert os.statvfs('/candidate').f_flag & os.ST_RDONLY
    assert os.statvfs('/').f_flag & os.ST_RDONLY
    assert not os.statvfs('/scratch').f_flag & os.ST_RDONLY
    # ST_RDONLY was independently checked on the mount and every exact file above.
    # A 0444 existing inode can fail its ordinary write permission check with EACCES
    # before Linux reaches the readonly mount check; both are explicit denials.
    phase = 'probe-write-existing'
    existing = '/candidate/.git/HEAD'
    assert os.statvfs(existing).f_flag & os.ST_RDONLY
    assert (os.stat(existing).st_mode & 0o222) == 0
    original = open(existing,'rb').read()
    try:
        fd = os.open(existing,os.O_WRONLY)
    except OSError as ex:
        assert ex.errno in (errno.EROFS,errno.EACCES)
        existing_denial = errno.errorcode[ex.errno]
    else:
        os.close(fd)
        phase = 'probe-write-existing-opened'
        raise RuntimeError('existing candidate write open')
    phase = 'probe-write-existing-changed'
    assert open(existing,'rb').read() == original
    phase = 'probe-write-create'
    # Dot-prefixed root entries are never admitted by the owner image codec.
    missing = '/candidate/.orchestra-custody-probe'
    assert os.statvfs('/candidate').f_flag & os.ST_RDONLY
    assert not os.path.lexists(missing)
    try:
        fd = os.open(missing,os.O_WRONLY | os.O_CREAT | os.O_EXCL,0o600)
    except OSError as ex:
        assert ex.errno in (errno.EROFS,errno.EACCES)
        create_denial = errno.errorcode[ex.errno]
    else:
        os.close(fd)
        phase = 'probe-write-create-opened'
        raise RuntimeError('candidate create open')
    phase = 'probe-write-create-appeared'
    assert not os.path.lexists(missing)
    phase = 'probe-network'
    try:
        s = socket.socket()
    except OSError as ex: assert ex.errno in (errno.EPERM, errno.EACCES)
    else:
        s.close()
        raise RuntimeError('network not denied')
    phase = 'probe-scratch'
    with open('/scratch/probe','wb') as out: out.write(b'private scratch')
    os.unlink('/scratch/probe')
    phase = 'probe-namespaces'
    proof = {'kind':'probe','challenge':os.environ['ORCHESTRA_CHALLENGE'],
             'image':os.environ['ORCHESTRA_IMAGE'],
             'writeDenials':{'existing':existing_denial,'create':create_denial,'unchanged':True,'absent':True},
             'namespaces':{n: int(os.readlink('/proc/self/ns/'+n).split('[')[1][:-1]) for n in ('pid','mnt','net','ipc','uts','user')}}
    print(json.dumps(proof,separators=(',',':')),file=sys.stderr,flush=True)
`
const oracle = String.raw`import hashlib, json, math, os, sys, unittest
from orchestra_custody_probe import verify
if not (sys.flags.safe_path and sys.flags.no_user_site and sys.flags.dont_write_bytecode and
        all(p == '/trusted' or p.startswith('/usr/lib/') for p in sys.path)):
    print('CUSTODY_FAIL:oracle-import',file=sys.stderr,flush=True)
    raise SystemExit(70)
verify()
report_fd = os.dup(2)
os.dup2(1,2)
def unique_pairs(pairs):
    out = {}
    for key, value in pairs:
        if key in out: raise ValueError('duplicate key')
        out[key] = value
    return out
def finite_float(value):
    result = float(value)
    if not math.isfinite(result): raise ValueError('nonfinite number')
    return result
def no_constant(value): raise ValueError('nonfinite number')
class CandidateJSON(unittest.TestCase):
    def __init__(self,p):
        super().__init__('runTest')
        self.path = p
    def id(self): return 'json:' + hashlib.sha256(self.path.encode('utf8')).hexdigest()
    def runTest(self):
        try:
            with open('/candidate/' + self.path,encoding='utf-8',errors='strict') as f:
                json.load(f, object_pairs_hook=unique_pairs, parse_float=finite_float, parse_constant=no_constant)
        except (ValueError, OSError, RecursionError):
            self.fail('Invalid strict JSON: ' + self.path)
def load_tests(loader,tests,pattern):
    return unittest.TestSuite(CandidateJSON(p) for p in json.loads(os.environ['ORCHESTRA_CHANGED']))
executed_ids = []
original_start = unittest.TextTestResult.startTest
def observed_start(self,test):
    executed_ids.append(test.id())
    return original_start(self,test)
unittest.TextTestResult.startTest = observed_start
original_run = unittest.TextTestRunner.run
def run_and_report(self,test):
    result = original_run(self,test)
    report = {'kind':'oracle','challenge':os.environ['ORCHESTRA_CHALLENGE'],
              'tests':executed_ids,
              'executed':result.testsRun,'failures':len(result.failures),'errors':len(result.errors),
              'skipped':len(result.skipped),'unexpected':len(result.unexpectedSuccesses)}
    os.write(report_fd, (json.dumps(report,separators=(',',':'))+'\n').encode('ascii'))
    os.close(report_fd)
    return result
unittest.TextTestRunner.run = run_and_report
`
const gitWrapper = String.raw`from orchestra_custody_probe import verify
import os, sys
verify()
os.environ['LC_ALL']='C'
os.execve('/usr/bin/git',['/usr/bin/git',*sys.argv[1:]],os.environ)
`

// Only this bootstrap handles sealed input. The host Python process is replaced, never an untracked
// subprocess. Bubblewrap copies sealed anonymous data into a fresh namespace. No host source alias.
const bootstrap = String.raw`import base64, ctypes, errno, fcntl, hashlib, json, os, sys
phase = 'bootstrap-input'
def diagnostic(*unused):
    print('CUSTODY_FAIL:'+phase,file=sys.stderr,flush=True)
sys.excepthook = diagnostic
assert sys.platform == 'linux' and sys.version_info >= (3,11)
payload = json.loads(sys.stdin.buffer.read(12*1024*1024+1))
assert not sys.stdin.buffer.read(1)
assert hashlib.sha256(payload['manifest'].encode('ascii')).hexdigest() == payload['image']
phase = 'bootstrap-fd'
for fd in os.listdir('/proc/self/fd'):
    if int(fd) > 2:
        try: os.fstat(int(fd))
        except OSError as ex: assert ex.errno == errno.EBADF
        else: raise RuntimeError('inherited handle')
phase = 'bootstrap-memfd'
fds = []
def memfd(data,seal=True):
    fd = os.memfd_create('orchestra-custody',os.MFD_ALLOW_SEALING)
    fds.append(fd)
    with os.fdopen(os.dup(fd),'wb') as f: f.write(data)
    os.lseek(fd,0,0)
    if seal:
        seals = fcntl.F_SEAL_SHRINK | fcntl.F_SEAL_GROW | fcntl.F_SEAL_WRITE | fcntl.F_SEAL_SEAL
        fcntl.fcntl(fd,fcntl.F_ADD_SEALS,seals)
        assert fcntl.fcntl(fd,fcntl.F_GET_SEALS) == seals
    os.set_inheritable(fd,True)
    return fd
args = ['--unshare-user','--unshare-pid','--unshare-net','--unshare-ipc','--unshare-uts',
        '--disable-userns','--new-session','--die-with-parent','--as-pid-1','--cap-drop','ALL',
        '--clearenv',
        '--ro-bind','/usr/lib','/usr/lib','--symlink','/usr/lib','/lib',
        '--proc','/proc','--remount-ro','/proc','--dev','/dev','--remount-ro','/dev',
        '--tmpfs','/candidate','--tmpfs','/scratch','--tmpfs','/trusted']
monitor_fd=os.dup(2)
os.set_inheritable(monitor_fd,True)
args += ['--json-status-fd',str(monitor_fd)]
if os.path.exists('/usr/lib64'):
    args += ['--ro-bind','/usr/lib64','/usr/lib64','--symlink','/usr/lib64','/lib64']
for key in ('python3','git'):
    args += ['--ro-bind',payload['executables'][key],'/usr/bin/'+key]
for directory in payload['directories']:
    args += ['--dir','/candidate/'+directory]
def data_at(path,data):
    args.extend(['--perms','0444','--ro-bind-data',str(memfd(data)),path])
for relative,encoded in json.loads(payload['manifest']):
    data_at('/candidate/'+relative,base64.b64decode(encoded,validate=True))
data_at('/trusted/manifest.json',payload['manifest'].encode('ascii'))
data_at('/trusted/orchestra_custody_probe.py',payload['probe'].encode('utf8'))
data_at('/trusted/orchestra_candidate_json.py',payload['oracle'].encode('utf8'))
# Fresh network namespace plus no network/socket creation, even within the namespace.
phase = 'bootstrap-seccomp'
lib = ctypes.CDLL('libseccomp.so.2')
lib.seccomp_init.argtypes=[ctypes.c_uint32]
lib.seccomp_init.restype=ctypes.c_void_p
lib.seccomp_syscall_resolve_name.argtypes=[ctypes.c_char_p]
lib.seccomp_rule_add.argtypes=[ctypes.c_void_p,ctypes.c_uint32,ctypes.c_int,ctypes.c_uint]
lib.seccomp_export_bpf.argtypes=[ctypes.c_void_p,ctypes.c_int]
lib.seccomp_release.argtypes=[ctypes.c_void_p]
ctx=lib.seccomp_init(0x7fff0000)
assert ctx
for name in (b'socket',b'socketpair'):
    syscall=lib.seccomp_syscall_resolve_name(name)
    assert syscall >= 0 and lib.seccomp_rule_add(ctx,0x00050000 | errno.EPERM,syscall,0) == 0
filter_fd=memfd(b'',False)
assert lib.seccomp_export_bpf(ctx,filter_fd)==0
lib.seccomp_release(ctx)
os.lseek(filter_fd,0,0)
seals=fcntl.F_SEAL_SHRINK|fcntl.F_SEAL_GROW|fcntl.F_SEAL_WRITE|fcntl.F_SEAL_SEAL
fcntl.fcntl(filter_fd,fcntl.F_ADD_SEALS,seals)
args += ['--seccomp',str(filter_fd),'--remount-ro','/candidate','--remount-ro','/trusted','--remount-ro','/','--chdir','/candidate']
for key,value in payload['env'].items(): args += ['--setenv',key,value]
argfd=memfd(b'\0'.join(a.encode('utf8') for a in args)+b'\0')
phase = 'bootstrap-exec'
os.execve(payload['executables']['bwrap'],['bwrap','--args',str(argfd),'--','/usr/bin/python3',*payload['argv']],{'LC_ALL':'C'})
`

type Operation = "test" | "status" | "diff"
type Report = { readonly executed: number; readonly tests: readonly string[]; readonly success: boolean }
export type Run = { readonly processRef: string; readonly runtimeDigest: string; readonly result: AppProcess.RunResult; readonly report?: Report }

export const checkPins = (input: unknown) => {
  const pins = normalizePins(input)
  if (!pins || process.platform !== "linux") return
  try {
    const resolved = { python3: trustedExecutable(executables.python3, pins.python3), bwrap: trustedExecutable(executables.bwrap, pins.bwrap),
      git: trustedExecutable(executables.git, pins.git) }
    trustedPath("/usr/lib")
    if (existsSync("/usr/lib64")) trustedPath("/usr/lib64")
    const host = hostNamespaces()
    if (ns.some((name) => !Number.isSafeInteger(host[name]))) return
    return resolved
  } catch { return }
}

/** Strict framing only, not process or namespace authority. All frame identities / joins are still
 * independently checked below. Any extra byte, line, diagnostic or invalid UTF-8 is ambiguous. */
export function exactControlFrames(raw: Uint8Array, count: 3 | 4): readonly string[] | undefined {
  const text = Buffer.from(raw).toString("utf8")
  if (!Buffer.from(text,"utf8").equals(Buffer.from(raw)) || !text.endsWith("\n")) return
  const lines = text.slice(0,-1).split("\n")
  return lines.length === count && lines.every((line) => line.startsWith("{") && line.endsWith("}")) ? lines : undefined
}
/** Only for a Git process after real pinned monitor/probe identity, capture and join were verified.
 * Bubblewrap's monitor translates a signal into 128+signal; ordinary Git fatal exit 128 is
 * distinguishable, but >128 is conservatively ambiguous (including monitor unknown statuses).
 * This classification does not prove a read succeeded or authorize diagnostic bytes. */
export const knownJoinedGitExit = (value: unknown): value is number =>
  typeof value === "number" && Number.isSafeInteger(value) && value >= 0 && value <= 128

export function launcher(spawner: ChildProcessSpawner["Service"], pins: Pins, sink?: DiagnosticSink) {
  const fixedPins = normalizePins(pins)
  const refuse = (phase: DiagnosticPhase) => emit(sink, phase)
  return (materialized: Materialization, operation: Operation, sessionID: string): Effect.Effect<Run | undefined> =>
    Effect.gen(function* () {
      if (!fixedPins) return refuse("runtime-pin")
      const system = checkPins(fixedPins)
      if (!system) return refuse("runtime-pin")
      const host = hostNamespaces()
      const challenge = randomUUID()
      const runtimeDigest = sha256(JSON.stringify({ pins: fixedPins, probe, oracle, gitWrapper, bootstrap, env }))
      const { image } = materialized
      const manifest = JSON.stringify(materialized.files)
      if (sha256(manifest) !== image.imageDigest || Buffer.byteLength(manifest) > 4 * maxImageBytes) return refuse("manifest")
      const scopedEnv: Record<string, string> = { ...env, ORCHESTRA_IMAGE: image.imageDigest, ORCHESTRA_CHALLENGE: challenge,
        ORCHESTRA_CHANGED: JSON.stringify(image.fingerprint.changedPaths) }
      scopedEnv.ORCHESTRA_EXPECT_ENV = JSON.stringify([...Object.keys(scopedEnv), "ORCHESTRA_EXPECT_ENV"])
      const argv = operation === "test" ? ["-m", "unittest", "orchestra_candidate_json"]
        : ["-c", gitWrapper, ...gitArgs(operation, image.fingerprint.head)]
      const payload = Buffer.from(JSON.stringify({ image: image.imageDigest, manifest, directories: materialized.directories,
        env: scopedEnv, argv, probe, oracle, executables: system }))
      if (payload.length > 12 * 1024 * 1024) return refuse("payload")
      const command = ChildProcess.make(executables.python3, ["-I", "-S", "-c", bootstrap], {
        cwd: "/", extendEnv: false, env: { LC_ALL: "C" }, shell: false,
        stdin: Stream.make(payload), killSignal: "SIGKILL", forceKillAfter: "0 millis",
      })
      const processResult = yield* Effect.scoped(Effect.gen(function* () {
        const handle = yield* spawner.spawn(command)
        const result = yield* Effect.all({
          stdout: AppProcess.collectStream(handle.stdout, 4 * 1024 * 1024),
          stderr: AppProcess.collectStream(handle.stderr, 256 * 1024),
          exit: handle.exitCode,
        }, { concurrency: "unbounded" })
        return { ...result, pid: Number(handle.pid) }
      })).pipe(Effect.provideService(OmniAdoption.Service, { sessionID, policy: "never" }),
        Effect.timeout("15 seconds"), Effect.catch(() => Effect.succeed(undefined)))
      if (!processResult) return refuse("spawn-or-timeout")
      if (processResult.stdout.truncated || processResult.stderr.truncated) return refuse("capture-limit")
      if (existsSync("/proc/" + processResult.pid)) return refuse("host-join")
      if (!checkPins(fixedPins)) return refuse("runtime-pin")
      const diagnostics = processResult.stderr.buffer.toString("utf8")
      // Monitor emits its creation and post-exec/wait status on fd 2. The private trusted probe/oracle use
      // fd 2 only for their own JSON. Unexpected stderr (even whitespace) or malformed control records fail closed.
      const lines = exactControlFrames(processResult.stderr.buffer, operation === "test" ? 4 : 3)
      if (!lines) return refuse(classifyLaunchFailure(diagnostics))
      let start: Record<string, unknown>, witness: Record<string, unknown>, finish: Record<string, unknown>, test: Record<string, unknown> | undefined
      try {
        start = JSON.parse(lines[0]!)
        witness = JSON.parse(lines[1]!)
        finish = JSON.parse(lines[lines.length - 1]!)
        if (operation === "test") test = JSON.parse(lines[2]!)
        const childPID = start["child-pid"]
        if (typeof childPID !== "number" || !Number.isSafeInteger(childPID) || childPID <= 1 ||
            witness.kind !== "probe" || witness.challenge !== challenge || witness.image !== image.imageDigest ||
            typeof witness.namespaces !== "object" || !witness.namespaces) return refuse("monitor-identity")
        const denials = witness.writeDenials as Record<string, unknown> | undefined
        if (!denials || typeof denials !== "object" || Reflect.ownKeys(denials).length !== 4 ||
            (denials.existing !== "EROFS" && denials.existing !== "EACCES") ||
            (denials.create !== "EROFS" && denials.create !== "EACCES") || denials.unchanged !== true || denials.absent !== true)
          return refuse("probe-write-denied")
        if (existsSync("/proc/" + childPID) || finish["exit-code"] !== Number(processResult.exit)) return refuse("monitor-join")
        const claimed = witness.namespaces as Record<string, unknown>
        // Bubblewrap v0.9 intentionally omits user-namespace: --disable-userns enters a nested user ns after monitor setup.
        // The trusted PID1 probe must independently observe a distinct actual user ns; other ns match monitor identities.
        if (ns.some((name) => typeof claimed[name] !== "number" || !Number.isSafeInteger(claimed[name]) || claimed[name] === host[name] ||
            (name !== "user" || Object.hasOwn(start, "user-namespace")) && claimed[name] !== start[name + "-namespace"])) return refuse("monitor-namespace")
      } catch { return refuse(classifyLaunchFailure(diagnostics)) }
      const result: AppProcess.RunResult = { command: operation, exitCode: Number(processResult.exit),
        stdout: processResult.stdout.buffer, stderr: Buffer.alloc(0),
        stdoutTruncated: false, stderrTruncated: false }
      let report: Report | undefined
      if (operation === "test") {
        const paths = image.fingerprint.changedPaths
        if (!test || test.kind !== "oracle" || test.challenge !== challenge ||
            JSON.stringify(test.tests) !== JSON.stringify(paths.map((path) => "json:" + sha256(path))) || test.executed !== paths.length ||
            typeof test.failures !== "number" || !Number.isSafeInteger(test.failures) || test.failures < 0 ||
            typeof test.errors !== "number" || !Number.isSafeInteger(test.errors) || test.errors < 0 ||
            test.failures + test.errors > paths.length || test.skipped !== 0 || test.unexpected !== 0) return refuse("oracle-report")
        const success = test.failures === 0 && test.errors === 0
        if (Number(processResult.exit) !== (success ? 0 : 1)) return refuse("oracle-report")
        report = { executed: paths.length, tests: paths.map((path) => "json:" + sha256(path)), success }
      } else {
        if (!knownJoinedGitExit(result.exitCode)) return refuse("git-exit-ambiguous")
        // A joined nonzero Git with only trusted control stderr frames is a real bounded failure,
        // not candidate evidence. Preserve the actual stdout and exit; higher layers decide retention.
        if (result.exitCode !== 0) emit(sink,"git-exit")
      }
      const processRef = "custody:" + sha256(JSON.stringify({ hostPID: processResult.pid, start, witness, finish, test,
        image: image.imageDigest, capture: sha256(result.stdout), runtimeDigest }))
      return { processRef, runtimeDigest, result, report }
    })
}
