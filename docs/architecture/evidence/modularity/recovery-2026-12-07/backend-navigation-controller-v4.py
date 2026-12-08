#!/usr/bin/env python3
"""Frozen Backend README producer. Execute only in the reviewed Linux Actions job."""
import base64
import contextlib
import hashlib
import json
import math
import os
import pathlib
import re
import selectors
import signal
import stat
import subprocess
import sys
import time
import urllib.error
import urllib.request

ROOT = None
OWN = None
OWNER = None
CONFIG = None
ACTIVE = None
ALARM_CODE = "DEADLINE_EXPIRED"
MODE = None
FINALIZER_CLOCK = None
AUTH_TOKEN = os.environ.pop("GH_TOKEN", "")
os.environ.pop("GITHUB_TOKEN", None)
TREE_CACHE = {}
PUBLIC_COMMANDS = []
CURRENT_STAGE = "BOOTSTRAP"
FIRST = None

class Failure(Exception):
    def __init__(self, code):
        self.code = code

def need(condition, code):
    if not condition:
        raise Failure(code)

def tick():
    if ACTIVE is not None and time.monotonic() >= ACTIVE:
        raise Failure(ALARM_CODE)

def alarm_handler(_signum, _frame):
    raise Failure(ALARM_CODE)

def cancel_handler(_signum, _frame):
    raise Failure("CANCELLED")

def arm(deadline, code):
    global ACTIVE, ALARM_CODE
    ACTIVE = deadline
    ALARM_CODE = code
    tick()
    signal.setitimer(signal.ITIMER_REAL, max(0.001, deadline - time.monotonic()))

@contextlib.contextmanager
def phase(seconds, code):
    old_deadline, old_code = ACTIVE, ALARM_CODE
    end = min(old_deadline, time.monotonic() + seconds)
    arm(end, code)
    try:
        yield end
    except Failure as error:
        # Remember an already known primary failure before a secondary outer deadline.
        record_failure(error.code)
        raise
    finally:
        arm(old_deadline, old_code)

def reject_constant(_value):
    raise Failure("JSON_NONFINITE")

def unique_pairs(pairs):
    result = {}
    for key, value in pairs:
        need(key not in result, "JSON_DUPLICATE_KEY")
        result[key] = value
    return result

def finite_float(text):
    value = float(text)
    need(math.isfinite(value), "JSON_NONFINITE")
    return value

def strict_json(raw):
    try:
        return json.loads(raw.decode("utf-8", "strict"), object_pairs_hook=unique_pairs,
                          parse_constant=reject_constant, parse_float=finite_float)
    except Failure:
        raise
    except Exception:
        raise Failure("JSON_INVALID") from None

def packed(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False,
                      allow_nan=False).encode("utf-8") + b"\n"

def identity(raw):
    return {"bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
            "blob": hashlib.sha1(b"blob " + str(len(raw)).encode("ascii") + b"\0" + raw).hexdigest()}

def is_sha(value, size=40):
    return isinstance(value, str) and re.fullmatch("[0-9a-f]{" + str(size) + "}", value) is not None

def integer(value):
    return type(value) is int

def safe_name(value):
    return isinstance(value, str) and bool(re.fullmatch("[a-z0-9.-]+", value)) and value not in (".", "..")

def read_regular(path, cap):
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        before = os.fstat(fd)
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1 and before.st_size <= cap,
             "FILE_TYPE_OR_SIZE")
        chunks = []
        total = 0
        while True:
            tick()
            part = os.read(fd, min(65536, cap + 1 - total))
            if not part:
                break
            chunks.append(part)
            total += len(part)
            need(total <= cap, "FILE_SIZE")
        after = os.fstat(fd)
        need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns, before.st_ctime_ns) ==
             (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns, after.st_ctime_ns),
             "FILE_CHANGED_DURING_READ")
        return b"".join(chunks)
    finally:
        os.close(fd)

def atomic(name, raw):
    need(safe_name(name), "OWNED_NAME")
    target = OWN / name
    temp = OWN / (name + ".next")
    need(not temp.exists() and not temp.is_symlink(), "OWNED_TEMP_EXISTS")
    fd = os.open(temp, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    try:
        view = memoryview(raw)
        while view:
            tick()
            written = os.write(fd, view)
            need(written > 0, "OWNED_WRITE")
            view = view[written:]
        os.fsync(fd)
    finally:
        os.close(fd)
    if target.exists() or target.is_symlink():
        item = target.lstat()
        need(stat.S_ISREG(item.st_mode) and item.st_nlink == 1, "OWNED_TARGET_TYPE")
    os.replace(temp, target)

def owned_json(name, cap=1048576):
    return strict_json(read_regular(OWN / name, cap))

def record_failure(code):
    global FIRST
    if FIRST is None:
        FIRST = {"stage": CURRENT_STAGE, "code": code}

def runtime_identity():
    run = os.environ.get("GITHUB_RUN_ID", "")
    attempt = os.environ.get("GITHUB_RUN_ATTEMPT", "")
    head = os.environ.get("GITHUB_SHA", "")
    need(re.fullmatch("[1-9][0-9]*", run) is not None and attempt == "1", "RUN_IDENTITY")
    need(is_sha(head), "HEAD_IDENTITY")
    need(os.environ.get("GITHUB_REPOSITORY") == "gustavomhss/hugr-orchestra", "REPOSITORY_IDENTITY")
    need(os.environ.get("RUNNER_OS") == "Linux", "LINUX_REQUIRED")
    return {"runId": int(run), "attempt": int(attempt), "head": head}

def own(mode):
    global ROOT, OWN, OWNER, CONFIG, MODE, FINALIZER_CLOCK
    MODE = mode
    need(len(sys.argv) == 5 and all(is_sha(x, 64) for x in sys.argv[2:]), "CONTROL_ARGUMENTS")
    actual = runtime_identity()
    ROOT = pathlib.Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True)
    temp = pathlib.Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    OWN = temp / ("backend-navigation-" + str(actual["runId"]) + "-" + str(actual["attempt"]))
    need(OWN.parent == temp and OWN.is_dir() and not OWN.is_symlink(), "OWNED_DIRECTORY")
    directory = OWN.stat()
    need(stat.S_IMODE(directory.st_mode) == 0o700 and directory.st_uid == os.getuid(), "OWNED_DIRECTORY_MODE")
    OWNER = owned_json("owner.json", 32768)
    need(set(OWNER) == {"schemaVersion", "repository", "source", "freeze", "head", "run", "attempt",
                        "started", "deadline", "plan"}, "OWNER_SCHEMA")
    need(OWNER["schemaVersion"] == 1 and OWNER["repository"] == "gustavomhss/hugr-orchestra"
         and OWNER["source"] == "a578c8fa11d9d2ad105518c962df1dccfe435f87"
         and OWNER["freeze"] == "2b1da80085f251ba16620dede884cd039426b825"
         and OWNER["head"] == actual["head"] and OWNER["run"] == actual["runId"]
         and OWNER["attempt"] == actual["attempt"], "OWNER_IDENTITY")
    started, deadline = OWNER["started"], OWNER["deadline"]
    need(type(started) in (int, float) and type(deadline) in (int, float)
         and math.isfinite(started) and math.isfinite(deadline)
         and 0 < started <= time.monotonic() and deadline == started + 360, "OWNER_CLOCK")
    signal.signal(signal.SIGALRM, alarm_handler)
    signal.signal(signal.SIGTERM, cancel_handler)
    signal.signal(signal.SIGINT, cancel_handler)
    if mode == "finalize":
        observed_clock = globals().get("REVIEWED_FINALIZER_CLOCK")
        need(isinstance(observed_clock, dict) and set(observed_clock) == {"started", "deadline"},
             "FINALIZER_CLOCK_SCHEMA")
        need(type(observed_clock["started"]) in (int, float)
             and type(observed_clock["deadline"]) in (int, float)
             and math.isfinite(observed_clock["started"]) and math.isfinite(observed_clock["deadline"])
             and OWNER["started"] <= observed_clock["started"] <= time.monotonic()
             and observed_clock["deadline"] == min(deadline, observed_clock["started"] + 55),
             "FINALIZER_CLOCK_IDENTITY")
        FINALIZER_CLOCK = dict(observed_clock)
        arm(FINALIZER_CLOCK["deadline"] - 15, "FINALIZER_BOOTSTRAP_DEADLINE")
    else:
        arm(deadline - 60, "WHOLE_DEADLINE")
    plan = OWNER["plan"]
    need(set(plan) == {"controller", "config", "pieces"}, "PLAN_SCHEMA")
    digest = hashlib.sha256(packed(plan).rstrip(b"\n")).hexdigest()
    need(digest == sys.argv[4] and plan["controller"]["sha256"] == sys.argv[2]
         and plan["config"]["sha256"] == sys.argv[3], "PLAN_IDENTITY")
    recovered = globals().get("REVIEWED_FINALIZER_PAYLOADS")
    if mode == "finalize":
        need(isinstance(recovered, dict) and set(recovered) == {"controller", "config"}, "FINALIZER_PAYLOADS")
        control_raw, config_raw = recovered["controller"], recovered["config"]
    else:
        control_raw = read_regular(OWN / "controller.py", 131072)
        config_raw = read_regular(OWN / "config.json", 32768)
    need(identity(control_raw) == plan["controller"] and identity(config_raw) == plan["config"],
         "CONTROL_PAYLOAD_IDENTITY")
    CONFIG = strict_json(config_raw)
    need(CONFIG["repository"] == OWNER["repository"] and CONFIG["source"]["commit"] == OWNER["source"]
         and CONFIG["freeze"]["commit"] == OWNER["freeze"] and CONFIG["limits"]["wholeSeconds"] == 360
         and CONFIG["limits"]["finalizerReserveSeconds"] == 60 and CONFIG["limits"]["bookkeepingSeconds"] == 3
         and CONFIG["limits"]["cleanupSeconds"] == 10 and CONFIG["limits"]["projectionSeconds"] == 5
         and CONFIG["limits"]["finalizerInternalSeconds"] == 55,
         "CONFIG_IDENTITY")
    need(sys.version_info[:2] == (3, 12), "PYTHON_VERSION")
    expected_parts = {"controller": [], "config": []}
    pieces = plan["pieces"]
    need(isinstance(pieces, list) and 2 <= len(pieces) <= 32, "PARTS_SCHEMA")
    names = set()
    for piece in pieces:
        need(set(piece) == {"name", "bytes", "sha256"} and safe_name(piece["name"])
             and integer(piece["bytes"]) and 0 < piece["bytes"] <= 9000
             and is_sha(piece["sha256"], 64) and piece["name"] not in names, "PART_IDENTITY")
        match = re.fullmatch("(controller|config)\\.part-([0-9]{3})", piece["name"])
        need(match is not None, "PART_NAME")
        kind = match.group(1)
        need(int(match.group(2)) == len(expected_parts[kind]), "PART_ORDER")
        expected_parts[kind].append(piece)
        names.add(piece["name"])
    need(sum(p["bytes"] for p in expected_parts["controller"]) == len(control_raw)
         and sum(p["bytes"] for p in expected_parts["config"]) == len(config_raw), "PART_BYTES")
    complete = True
    for kind, raw in (("controller", control_raw), ("config", config_raw)):
        at = 0
        for piece in expected_parts[kind]:
            part = raw[at:at + piece["bytes"]]
            need(hashlib.sha256(part).hexdigest() == piece["sha256"], "PART_PLAN_HASH")
            at += piece["bytes"]
            try:
                complete = complete and read_regular(OWN / piece["name"], piece["bytes"]) == part
            except (OSError, Failure):
                complete = False
        try:
            filename = "controller.py" if kind == "controller" else "config.json"
            complete = complete and read_regular(OWN / filename, len(raw)) == raw
        except (OSError, Failure):
            complete = False
    if mode == "run":
        need(complete, "MATERIALIZATION_INCOMPLETE")
    return actual, complete

def process_environment():
    environment = {"PATH": os.environ.get("PATH", ""), "HOME": os.environ.get("HOME", ""),
                   "LANG": "C.UTF-8", "LC_ALL": "C.UTF-8", "CI": "true",
                   "GIT_OPTIONAL_LOCKS": "0", "GIT_TERMINAL_PROMPT": "0",
                   "TMPDIR": str(OWN / "process-tmp")}
    return environment

def process_record(pid):
    try:
        raw = pathlib.Path("/proc", str(pid), "stat").read_text("utf-8")
        fields = raw[raw.rfind(")") + 2:].split()
        return {"pid": pid, "state": fields[0], "ppid": int(fields[1]), "pgid": int(fields[2]),
                "sid": int(fields[3]), "start": int(fields[19])}
    except FileNotFoundError:
        return None

def members(record):
    leader = process_record(record["pid"])
    need(leader is None or leader["start"] == record["start"], "PROCESS_ID_REUSED")
    result = []
    with os.scandir("/proc") as entries:
        for entry in entries:
            tick()
            if not entry.name.isdigit():
                continue
            item = process_record(int(entry.name))
            if item and item["pgid"] == record["pgid"] and item["state"] != "Z":
                need(item["sid"] == record["pgid"] and item["start"] >= record["start"],
                     "PROCESS_OWNERSHIP")
                result.append(item["pid"])
    return result

def journal(value):
    atomic("children.json", packed(value))

def stop_group(record, child=None, hard_end=None):
    end = min(ACTIVE, time.monotonic() + 2.5, hard_end if hard_end is not None else ACTIVE)
    live = members(record)
    if live:
        os.killpg(record["pgid"], signal.SIGTERM)
        grace = min(end, time.monotonic() + 0.35)
        while time.monotonic() < grace and members(record):
            time.sleep(0.02)
        if members(record):
            os.killpg(record["pgid"], signal.SIGKILL)
    if child is not None:
        child.wait(timeout=max(0.001, end - time.monotonic()))
    while time.monotonic() < end and members(record):
        time.sleep(0.02)
    need(not members(record), "PROCESS_GROUP_NOT_EXITED")

def execute(argv, kind, seconds, expected=0, public=False):
    started = time.monotonic()
    cap = CONFIG["limits"]["combinedCommandBytes"]
    result = {"kind": kind, "exitCode": None, "expectedExitCode": expected, "stdoutBytes": 0,
              "stderrBytes": 0, "timedOut": False, "outputLimit": False, "groupExited": False,
              "durationMs": 0}
    child = None
    record = None
    streams = None
    out = bytearray()
    err = bytearray()
    failure = None
    with phase(seconds, "COMMAND_DEADLINE") as hard_end:
        try:
            mask = signal.pthread_sigmask(signal.SIG_BLOCK, {signal.SIGALRM, signal.SIGTERM, signal.SIGINT})
            try:
                child = subprocess.Popen(argv, cwd=ROOT, env=process_environment(),
                                         stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
                                         stderr=subprocess.PIPE, start_new_session=True)
                observed = process_record(child.pid)
                need(observed is not None, "CHILD_START_IDENTITY")
                record = {"pid": child.pid, "pgid": child.pid, "start": observed["start"], "kind": kind}
                need(observed["pgid"] == child.pid and observed["sid"] == child.pid, "CHILD_SESSION")
                journal([record])
            finally:
                signal.pthread_sigmask(signal.SIG_SETMASK, mask)
            streams = selectors.DefaultSelector()
            for pipe, target in ((child.stdout, out), (child.stderr, err)):
                os.set_blocking(pipe.fileno(), False)
                streams.register(pipe, selectors.EVENT_READ, target)
            while streams.get_map():
                tick()
                if time.monotonic() >= hard_end - 3:
                    result["timedOut"] = True
                    raise Failure("COMMAND_TIMEOUT")
                for key, _event in streams.select(min(0.05, max(0, hard_end - 3 - time.monotonic()))):
                    chunk = os.read(key.fileobj.fileno(), min(65536, cap + 1 - len(out) - len(err)))
                    if not chunk:
                        streams.unregister(key.fileobj)
                        continue
                    key.data.extend(chunk)
                    if len(out) + len(err) > cap:
                        result["outputLimit"] = True
                        raise Failure("COMMAND_OUTPUT_LIMIT")
            child.wait(timeout=max(0.001, hard_end - 3 - time.monotonic()))
            result["exitCode"] = child.returncode
            need(child.returncode == expected, "COMMAND_EXIT")
        except Failure as error:
            record_failure(error.code)
            if error.code in ("COMMAND_DEADLINE", "COMMAND_TIMEOUT", "WHOLE_DEADLINE"):
                result["timedOut"] = True
            failure = error
        except subprocess.TimeoutExpired:
            result["timedOut"] = True
            failure = Failure("COMMAND_TIMEOUT")
            record_failure(failure.code)
        except Exception:
            failure = Failure("COMMAND_INTERNAL")
            record_failure(failure.code)
        finally:
            if streams is not None:
                streams.close()
            if record is not None:
                try:
                    stop_group(record, child, hard_end)
                    result["groupExited"] = True
                    journal([])
                except Exception:
                    if failure is None:
                        failure = Failure("PROCESS_GROUP_NOT_EXITED")
                        record_failure(failure.code)
            if child is not None and record is None:
                try:
                    os.killpg(child.pid, signal.SIGKILL)
                except ProcessLookupError:
                    pass
                try:
                    child.wait(timeout=max(0.001, hard_end - time.monotonic()))
                except Exception:
                    pass
            if child is not None:
                result["exitCode"] = child.poll()
                if child.stdout is not None:
                    child.stdout.close()
                if child.stderr is not None:
                    child.stderr.close()
            result["stdoutBytes"] = len(out)
            result["stderrBytes"] = len(err)
            result["durationMs"] = round((time.monotonic() - started) * 1000)
            if public:
                PUBLIC_COMMANDS.append(result)
    if failure is not None:
        raise failure
    return bytes(out), bytes(err), result

def git(args, seconds=20):
    raw, _err, _result = execute(["git", "-c", "core.fsmonitor=false", "-c", "core.untrackedCache=false",
                                  "-c", "core.preloadIndex=false", *args], "git", seconds)
    return raw

def path_in_checkout(relative):
    need(isinstance(relative, str) and relative and len(relative.encode("utf-8")) <= 4096
         and not relative.startswith("/") and "\\" not in relative
         and not any(ord(c) < 32 or ord(c) == 127 for c in relative)
         and all(x not in ("", ".", "..") for x in relative.split("/")), "TRACKED_PATH")
    path = ROOT
    for part in relative.split("/")[:-1]:
        path = path / part
        info = path.lstat()
        need(stat.S_ISDIR(info.st_mode) and not stat.S_ISLNK(info.st_mode), "TRACKED_PARENT")
    return ROOT / relative

def tree_entries(tree):
    need(is_sha(tree), "TREE_IDENTITY")
    if tree in TREE_CACHE:
        return TREE_CACHE[tree]
    pending = [(tree, "")]
    found = []
    paths = set()
    while pending:
        tick()
        tree_sha, prefix = pending.pop()
        raw = git(["ls-tree", "-z", tree_sha])
        for row in raw.split(b"\0"):
            if not row:
                continue
            header, name_raw = row.split(b"\t", 1)
            mode, kind, blob = header.decode("ascii", "strict").split(" ")
            name = name_raw.decode("utf-8", "strict")
            need(name not in ("", ".", "..") and "/" not in name and "\\" not in name
                 and not any(ord(c) < 32 or ord(c) == 127 for c in name) and is_sha(blob), "TREE_ENTRY")
            path = prefix + name
            need(path not in paths, "TREE_DUPLICATE_PATH")
            paths.add(path)
            if kind == "tree":
                need(mode == "040000" and len(path.split("/")) <= 64, "TREE_DIRECTORY")
                pending.append((blob, path + "/"))
                continue
            need(kind == "blob" and mode in ("100644", "100755", "120000"), "TREE_ENTRY_KIND")
            found.append({"path": path, "mode": mode, "blob": blob})
    found.sort(key=lambda x: x["path"])
    TREE_CACHE[tree] = found
    return found

def physical(entry):
    path = path_in_checkout(entry["path"])
    info = path.lstat()
    mode = entry["mode"]
    if mode == "120000":
        need(stat.S_ISLNK(info.st_mode) and stat.S_IMODE(info.st_mode) == 0o777, "TRACKED_SYMLINK_MODE")
        raw = os.readlink(path).encode("utf-8", "strict")
        item = identity(raw)
        item["physicalMode"] = stat.S_IMODE(info.st_mode)
        return item
    need(stat.S_ISREG(info.st_mode) and info.st_nlink == 1
         and stat.S_IMODE(info.st_mode) == (0o755 if mode == "100755" else 0o644), "TRACKED_FILE_MODE")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    try:
        before = os.fstat(fd)
        need((before.st_dev, before.st_ino, before.st_mode, before.st_size) ==
             (info.st_dev, info.st_ino, info.st_mode, info.st_size), "TRACKED_FILE_RACE")
        blob = hashlib.sha1(b"blob " + str(before.st_size).encode("ascii") + b"\0")
        sha = hashlib.sha256()
        size = 0
        while True:
            tick()
            data = os.read(fd, 65536)
            if not data:
                break
            size += len(data)
            need(size <= before.st_size, "TRACKED_FILE_GREW")
            blob.update(data)
            sha.update(data)
        after = os.fstat(fd)
        need(size == before.st_size and
             (before.st_dev, before.st_ino, before.st_size, before.st_mode, before.st_mtime_ns, before.st_ctime_ns) ==
             (after.st_dev, after.st_ino, after.st_size, after.st_mode, after.st_mtime_ns, after.st_ctime_ns),
             "TRACKED_FILE_CHANGED")
        return {"bytes": size, "sha256": sha.hexdigest(), "blob": blob.hexdigest(),
                "physicalMode": stat.S_IMODE(before.st_mode)}
    finally:
        os.close(fd)

def checkout_snapshot(entries, replacement=None):
    digest = hashlib.sha256()
    total = 0
    special = {}
    pinned = {item["path"]: item for item in CONFIG["sourceInputs"]}
    pinned[CONFIG["freeze"]["companion"]["path"]] = CONFIG["freeze"]["companion"]
    observed_pins = set()
    for entry in entries:
        tick()
        current = physical(entry)
        expected_blob = replacement["blob"] if replacement is not None and entry["path"] == CONFIG["readme"]["path"] else entry["blob"]
        need(current["blob"] == expected_blob, "TRACKED_BYTES_CHANGED")
        if entry["path"] in pinned:
            pin = pinned[entry["path"]]
            need(entry["blob"] == pin["blob"] and current["bytes"] == (
                replacement["bytes"] if replacement is not None and entry["path"] == CONFIG["readme"]["path"] else pin["bytes"]),
                "INPUT_PIN_CHANGED")
            if "mode" in pin:
                need(entry["mode"] == pin["mode"], "INPUT_MODE_CHANGED")
            observed_pins.add(entry["path"])
        row = {"path": entry["path"], "mode": entry["mode"], **current}
        digest.update(packed(row))
        total += current["bytes"]
        if entry["path"] in (CONFIG["readme"]["path"], CONFIG["registry"]["path"], CONFIG["workflowPath"]):
            special[entry["path"]] = {"mode": entry["mode"], **current}
    need(observed_pins == set(pinned) and len(CONFIG["sourceInputs"]) == 45, "INPUT_POPULATION")
    need(set(special) == {CONFIG["readme"]["path"], CONFIG["registry"]["path"], CONFIG["workflowPath"]},
         "SPECIAL_PATH_POPULATION")
    return {"files": len(entries), "bytes": total, "sha256": digest.hexdigest(), "special": special,
            "frozenInputs": len(CONFIG["sourceInputs"])}

def git_metadata():
    root_git = git(["rev-parse", "--absolute-git-dir"]).decode("utf-8", "strict").strip()
    need(pathlib.Path(root_git) == ROOT / ".git" and not (ROOT / ".git").is_symlink(), "REAL_GIT_DIRECTORY")
    index_raw = git(["rev-parse", "--git-path", "index"]).decode("utf-8", "strict").strip()
    index = pathlib.Path(index_raw)
    if not index.is_absolute():
        index = ROOT / index
    need(index == ROOT / ".git" / "index" and not index.is_symlink(), "REAL_INDEX_PATH")
    refs = git(["for-each-ref", "--format=%(refname) %(objectname)"])
    status = git(["status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none"])
    untracked = git(["ls-files", "--others", "--exclude-standard", "-z"])
    head = git(["rev-parse", "HEAD"]).decode("ascii", "strict").strip()
    need(is_sha(head), "HEAD_FORMAT")
    return {"head": head, "headFile": identity(read_regular(ROOT / ".git" / "HEAD", 1024)),
            "refsSha256": hashlib.sha256(refs).hexdigest(), "refsBytes": len(refs),
            "index": identity(read_regular(index, 16777216)), "indexMode": stat.S_IMODE(index.stat().st_mode),
            "status": base64.b64encode(status).decode("ascii"),
            "untracked": base64.b64encode(untracked).decode("ascii")}

def metadata_equal(before, after, changed_readme=False):
    expected = dict(before)
    if changed_readme:
        expected["status"] = base64.b64encode((" M " + CONFIG["readme"]["path"] + "\0").encode("utf-8")).decode("ascii")
    need(after == expected, "GIT_METADATA_CHANGED")

def graph(actual):
    head = actual["head"]
    need(git(["rev-parse", "HEAD"]).decode("ascii").strip() == head, "CHECKOUT_HEAD")
    need(git(["show", "-s", "--format=%P", head]).decode("ascii").strip() == CONFIG["source"]["commit"],
         "Q_PARENT")
    need(git(["rev-parse", head + "^{tree}"]).decode("ascii").strip() != CONFIG["source"]["tree"], "Q_TREE")
    need(git(["rev-parse", CONFIG["source"]["commit"] + "^{tree}"]).decode("ascii").strip() == CONFIG["source"]["tree"],
         "R_TREE")
    need(git(["show", "-s", "--format=%P", CONFIG["source"]["commit"]]).decode("ascii").strip() == CONFIG["freeze"]["commit"],
         "R_PARENT")
    need(git(["rev-parse", CONFIG["freeze"]["commit"] + "^{tree}"]).decode("ascii").strip() == CONFIG["freeze"]["tree"],
         "FREEZE_TREE")
    need(git(["show", "-s", "--format=%P", CONFIG["freeze"]["commit"]]).decode("ascii").strip() == CONFIG["freeze"]["parent"],
         "FREEZE_PARENT")
    q_delta = git(["diff", "--name-status", "-z", "--no-renames", CONFIG["source"]["commit"], head, "--"])
    need(q_delta == ("A\0" + CONFIG["workflowPath"] + "\0").encode("utf-8"), "Q_WRITER_POPULATION")
    r_delta = git(["diff", "--name-status", "-z", "--no-renames", CONFIG["freeze"]["commit"], CONFIG["source"]["commit"], "--"])
    need(r_delta == ("M\0" + CONFIG["registry"]["path"] + "\0").encode("utf-8"), "R_WRITER_POPULATION")
    tree = git(["rev-parse", head + "^{tree}"]).decode("ascii").strip()
    need(is_sha(tree), "Q_TREE_FORMAT")
    return tree

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None

def api_get(path, allowed):
    need(MODE == "run" and path in allowed and AUTH_TOKEN, "API_ROUTE_OR_TOKEN")
    request = urllib.request.Request("https://api.github.com/repos/" + CONFIG["repository"] + path,
        headers={"Authorization": "Bearer " + AUTH_TOKEN, "Accept": "application/vnd.github+json",
                 "Accept-Encoding": "identity", "X-GitHub-Api-Version": "2022-11-28",
                 "User-Agent": "orchestra-frozen-backend-navigation"})
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        with phase(CONFIG["limits"]["apiRequestSeconds"], "API_REQUEST_DEADLINE"):
            with opener.open(request, timeout=CONFIG["limits"]["apiRequestSeconds"]) as response:
                need(response.status == 200 and response.geturl() == request.full_url, "API_RESPONSE")
                need(response.headers.get("Content-Encoding", "identity") == "identity", "API_ENCODING")
                raw = response.read(CONFIG["limits"]["apiResponseBytes"] + 1)
                need(len(raw) <= CONFIG["limits"]["apiResponseBytes"], "API_RESPONSE_SIZE")
        return strict_json(raw)
    except Failure:
        raise
    except Exception:
        raise Failure("API_REQUEST_FAILED") from None

def api_identity(actual, q_tree):
    run = str(actual["runId"])
    attempt = str(actual["attempt"])
    q_path = "/git/commits/" + actual["head"]
    r_path = "/git/commits/" + CONFIG["source"]["commit"]
    f_path = "/git/commits/" + CONFIG["freeze"]["commit"]
    run_path = "/actions/runs/" + run + "/attempts/" + attempt
    jobs_path = run_path + "/jobs?per_page=100"
    allowed = {q_path, r_path, f_path, run_path, jobs_path}
    with phase(CONFIG["limits"]["apiSeconds"], "API_METADATA_DEADLINE"):
        for path, sha, parent, tree in (
            (q_path, actual["head"], CONFIG["source"]["commit"], q_tree),
            (r_path, CONFIG["source"]["commit"], CONFIG["freeze"]["commit"], CONFIG["source"]["tree"]),
            (f_path, CONFIG["freeze"]["commit"], CONFIG["freeze"]["parent"], CONFIG["freeze"]["tree"])):
            item = api_get(path, allowed)
            need(item["sha"] == sha and item["tree"]["sha"] == tree
                 and [entry["sha"] for entry in item["parents"]] == [parent], "API_COMMIT_BINDING")
        run_data = api_get(run_path, allowed)
        need(run_data["id"] == actual["runId"] and run_data["run_attempt"] == actual["attempt"]
             and run_data["head_sha"] == actual["head"] and run_data["head_branch"] == CONFIG["branch"]
             and run_data["path"] == CONFIG["workflowPath"] and run_data["event"] == "push"
             and run_data["status"] == "in_progress"
             and run_data["repository"]["full_name"] == CONFIG["repository"]
             and run_data["head_repository"]["full_name"] == CONFIG["repository"], "API_RUN_BINDING")
        jobs = api_get(jobs_path, allowed)
        need(jobs["total_count"] == 1 and len(jobs["jobs"]) == 1, "API_JOB_POPULATION")
        job = jobs["jobs"][0]
        need(integer(job["id"]) and job["id"] > 0 and job["name"] == CONFIG["jobName"]
             and job["run_id"] == actual["runId"] and job["run_attempt"] == actual["attempt"]
             and job["head_sha"] == actual["head"] and job["status"] == "in_progress"
             and "ubuntu-24.04" in job["labels"], "API_JOB_BINDING")
        path = "/actions/jobs/" + str(job["id"])
        allowed.add(path)
        again = api_get(path, allowed)
        need(again["id"] == job["id"] and again["run_id"] == actual["runId"]
             and again["run_attempt"] == actual["attempt"] and again["head_sha"] == actual["head"]
             and again["name"] == CONFIG["jobName"], "API_JOB_REBINDING")
        return {"runId": actual["runId"], "attempt": actual["attempt"], "jobId": job["id"],
                "head": actual["head"], "tree": q_tree, "workflowPath": CONFIG["workflowPath"],
                "workflowName": CONFIG["workflowName"], "jobName": CONFIG["jobName"],
                "event": "push", "branch": CONFIG["branch"], "operatingSystem": "ubuntu-24.04"}

def registry_inverse():
    raw = read_regular(path_in_checkout(CONFIG["registry"]["path"]), 65536)
    need(identity(raw) == CONFIG["registry"]["postimage"], "REGISTRY_POSTIMAGE")
    source = strict_json(raw)
    need(source["packages"]["core"]["domains"]["backend-toolkit"]["target"] == CONFIG["registry"]["after"],
         "REGISTRY_TARGET")
    quoted_after = json.dumps(CONFIG["registry"]["after"], ensure_ascii=False).encode("utf-8")
    quoted_before = json.dumps(CONFIG["registry"]["before"], ensure_ascii=False).encode("utf-8")
    need(raw.count(quoted_after) == 1 and identity(raw.replace(quoted_after, quoted_before, 1)) ==
         CONFIG["registry"]["preimage"], "REGISTRY_WHOLE_INVERSE")
    return True

def readme_inverse(original, generated):
    need(identity(original) == CONFIG["readme"]["preimage"], "README_PREIMAGE")
    need(0 < len(generated) <= CONFIG["limits"]["readmeBytes"], "README_OUTPUT_SIZE")
    before = CONFIG["registry"]["before"].encode("utf-8")
    after = CONFIG["registry"]["after"].encode("utf-8")
    need(original.count(before) == 1 and generated.count(after) == 1 and original != generated
         and generated.replace(after, before, 1) == original, "README_WHOLE_INVERSE")
    old_lines = original.decode("utf-8", "strict").splitlines(keepends=True)
    new_lines = generated.decode("utf-8", "strict").splitlines(keepends=True)
    need(len(old_lines) == len(new_lines), "README_LINE_POPULATION")
    differences = [(i + 1, old, new) for i, (old, new) in enumerate(zip(old_lines, new_lines)) if old != new]
    need(len(differences) == 1 and differences[0][1].rstrip("\n") == CONFIG["readme"]["beforeLine"],
         "README_ROW_DELTA")
    line, old, new = differences[0]
    need(len(old.encode("utf-8")) <= 1024 and len(new.encode("utf-8")) <= 1024, "README_ROW_SIZE")
    return {"line": line, "before": old.rstrip("\n"), "after": new.rstrip("\n"), "wholeInverse": True}

def toolchains():
    versions = {"python": ".".join(str(x) for x in sys.version_info[:3])}
    for key, argv in (("bun", ["bun", "--version"]), ("node", ["node", "--version"])):
        raw, _err, _result = execute(argv, "toolchain-" + key, 10)
        value = raw.decode("ascii", "strict").strip()
        need(value == CONFIG["toolchain"][key], "TOOLCHAIN_VERSION")
        versions[key] = value
    need(sys.version_info[:2] == tuple(CONFIG["toolchain"]["python"]), "TOOLCHAIN_PYTHON")
    return versions

PUBLIC_STAGES = frozenset(("BOOTSTRAP", "SOURCE_ADMISSION", "TOOLCHAIN", "RUNTIME_IDENTITY",
    "WRITE_PRODUCER", "VALIDATE_WRITE", "CHECK_PRODUCER", "VALIDATE_CHECK", "FINALIZATION",
    "RESTORATION", "PUBLIC_PROJECTION", "MATERIALIZATION"))

def check_first(value):
    need(value is None or (isinstance(value, dict) and set(value) == {"stage", "code"}
         and value["stage"] in PUBLIC_STAGES and value["code"] in PUBLIC_FAILURES), "FIRST_FAILURE_SCHEMA")
    return value

def check_commands(values):
    need(isinstance(values, list) and len(values) <= 2, "COMMAND_RECORD_POPULATION")
    keys = {"kind", "exitCode", "expectedExitCode", "stdoutBytes", "stderrBytes", "timedOut",
            "outputLimit", "groupExited", "durationMs"}
    for index, item in enumerate(values):
        need(isinstance(item, dict) and set(item) == keys and item["kind"] == ("write", "check")[index]
             and item["expectedExitCode"] == 0
             and (item["exitCode"] is None or (integer(item["exitCode"]) and -128 <= item["exitCode"] <= 255))
             and all(type(item[key]) is bool for key in ("timedOut", "outputLimit", "groupExited"))
             and all(integer(item[key]) and item[key] >= 0 for key in ("stdoutBytes", "stderrBytes", "durationMs"))
             and item["stdoutBytes"] + item["stderrBytes"] <= CONFIG["limits"]["combinedCommandBytes"] + 1
             and item["durationMs"] <= 360000, "COMMAND_RECORD_SCHEMA")
    return values

def commands_pass(values):
    return len(values) == 2 and all(item["exitCode"] == 0 and item["expectedExitCode"] == 0
        and item["groupExited"] and not item["timedOut"] and not item["outputLimit"]
        and item["durationMs"] <= CONFIG["limits"]["commandSeconds"] * 1000
        for item in values)

def check_state(value, actual):
    keys = {"schemaVersion", "actual", "stage", "firstFailure", "admitted", "executionFinished",
            "registryInverse", "runtime", "toolchain", "commands", "generated", "rowDelta",
            "generatedValidated", "after"}
    need(isinstance(value, dict) and set(value) == keys and value["schemaVersion"] == 1
         and value["actual"] == actual and value["stage"] in PUBLIC_STAGES
         and all(type(value[key]) is bool for key in ("admitted", "executionFinished", "registryInverse", "generatedValidated")),
         "RUN_STATE_SCHEMA")
    check_first(value["firstFailure"])
    check_commands(value["commands"])
    if value["runtime"] is not None:
        runtime = value["runtime"]
        need(set(runtime) == {"runId", "attempt", "jobId", "head", "tree", "workflowPath", "workflowName",
                              "jobName", "event", "branch", "operatingSystem"}
             and runtime["runId"] == actual["runId"] and runtime["attempt"] == actual["attempt"]
             and runtime["head"] == actual["head"] and is_sha(runtime["tree"])
             and integer(runtime["jobId"]) and runtime["jobId"] > 0
             and runtime["workflowPath"] == CONFIG["workflowPath"]
             and runtime["workflowName"] == CONFIG["workflowName"] and runtime["jobName"] == CONFIG["jobName"]
             and runtime["event"] == "push" and runtime["branch"] == CONFIG["branch"]
             and runtime["operatingSystem"] == "ubuntu-24.04", "RUN_METADATA_SCHEMA")
    if value["toolchain"] is not None:
        versions = value["toolchain"]
        need(set(versions) == {"bun", "node", "python"} and versions["bun"] == CONFIG["toolchain"]["bun"]
             and versions["node"] == CONFIG["toolchain"]["node"]
             and isinstance(versions["python"], str)
             and re.fullmatch("3\\.12\\.[0-9]{1,5}", versions["python"]) is not None, "TOOLCHAIN_SCHEMA")
    return value

def arm_record(actual, baseline_raw, mode):
    return {"schemaVersion": 1, "head": actual["head"], "runId": actual["runId"], "attempt": actual["attempt"],
            "baselineSha256": hashlib.sha256(baseline_raw).hexdigest(),
            "readme": CONFIG["readme"]["preimage"], "physicalMode": mode}

def run():
    global CURRENT_STAGE
    actual, _complete = own("run")
    state = {"schemaVersion": 1, "actual": actual, "stage": CURRENT_STAGE, "firstFailure": None,
             "admitted": False, "executionFinished": False, "registryInverse": False, "runtime": None,
             "toolchain": None, "commands": [], "generated": None, "rowDelta": None,
             "generatedValidated": False, "after": None}
    def save(finished=False, filename="state.json"):
        state["stage"] = CURRENT_STAGE
        state["firstFailure"] = FIRST
        state["commands"] = PUBLIC_COMMANDS
        state["executionFinished"] = finished
        atomic(filename, packed(state))
    try:
        CURRENT_STAGE = "SOURCE_ADMISSION"
        need(not (OWN / "armed.json").exists() and not (OWN / "baseline.json").exists()
             and not (OWN / "state.json").exists(), "SINGLE_INVOCATION")
        ensure_temp_directory()
        need(not list((OWN / "process-tmp").iterdir()), "PROCESS_TEMP_POPULATION")
        save()
        need(os.environ.get("GITHUB_EVENT_NAME") == "push"
             and os.environ.get("GITHUB_REF") == "refs/heads/" + CONFIG["branch"]
             and os.environ.get("GITHUB_JOB") == CONFIG["jobId"]
             and os.environ.get("GITHUB_WORKFLOW") == CONFIG["workflowName"]
             and os.environ.get("GITHUB_WORKFLOW_SHA") == actual["head"]
             and os.environ.get("GITHUB_WORKFLOW_REF") ==
                 CONFIG["repository"] + "/" + CONFIG["workflowPath"] + "@refs/heads/" + CONFIG["branch"],
             "WORKFLOW_ENVIRONMENT")
        q_tree = graph(actual)
        entries = tree_entries(q_tree)
        before_metadata = git_metadata()
        need(before_metadata["head"] == actual["head"] and before_metadata["status"] == ""
             and before_metadata["untracked"] == "", "SOURCE_NOT_CLEAN")
        before_checkout = checkout_snapshot(entries)
        state["registryInverse"] = registry_inverse()
        aliases_raw = strict_json(read_regular(path_in_checkout("script/module-registry.json"), 8192))
        aliases = sorted(({"alias": item["alias"], "path": item["path"]} for item in aliases_raw["modules"]),
                         key=lambda item: item["alias"])
        need(aliases == sorted(CONFIG["workspaceAliases"], key=lambda item: item["alias"])
             and len(aliases) == 34, "WORKSPACE_ALIAS_BINDING")
        original = read_regular(path_in_checkout(CONFIG["readme"]["path"]), CONFIG["limits"]["readmeBytes"])
        need(identity(original) == CONFIG["readme"]["preimage"], "README_PREIMAGE")
        CURRENT_STAGE = "TOOLCHAIN"
        state["toolchain"] = toolchains()
        CURRENT_STAGE = "RUNTIME_IDENTITY"
        state["runtime"] = api_identity(actual, q_tree)
        metadata_equal(before_metadata, git_metadata())
        baseline = {"schemaVersion": 1, "actual": actual, "qTree": q_tree,
                    "source": CONFIG["source"], "freeze": CONFIG["freeze"]["commit"],
                    "metadata": before_metadata, "checkout": before_checkout}
        baseline_raw = packed(baseline)
        atomic("readme.original", original)
        atomic("baseline.json", baseline_raw)
        state["admitted"] = True
        save()
        atomic("armed.json", packed(arm_record(actual, baseline_raw,
            before_checkout["special"][CONFIG["readme"]["path"]]["physicalMode"])))
        CURRENT_STAGE = "WRITE_PRODUCER"
        save()
        execute(CONFIG["commands"]["write"], "write", CONFIG["limits"]["commandSeconds"], public=True)
        CURRENT_STAGE = "VALIDATE_WRITE"
        generated = read_regular(path_in_checkout(CONFIG["readme"]["path"]), CONFIG["limits"]["readmeBytes"])
        row_delta = readme_inverse(original, generated)
        generated_identity = identity(generated)
        after_write = checkout_snapshot(entries, generated_identity)
        need(after_write["files"] == before_checkout["files"]
             and after_write["bytes"] == before_checkout["bytes"] + len(generated) - len(original),
             "GENERATED_TRACKED_POPULATION")
        metadata_equal(before_metadata, git_metadata(), changed_readme=True)
        CURRENT_STAGE = "CHECK_PRODUCER"
        save()
        execute(CONFIG["commands"]["check"], "check", CONFIG["limits"]["commandSeconds"], public=True)
        CURRENT_STAGE = "VALIDATE_CHECK"
        need(read_regular(path_in_checkout(CONFIG["readme"]["path"]), CONFIG["limits"]["readmeBytes"]) == generated,
             "CHECK_CHANGED_README")
        after_check = checkout_snapshot(entries, generated_identity)
        need(after_check == after_write, "CHECK_CHANGED_CHECKOUT")
        metadata_equal(before_metadata, git_metadata(), changed_readme=True)
        state["generated"] = generated_identity
        state["rowDelta"] = row_delta
        state["after"] = {"files": after_check["files"], "bytes": after_check["bytes"], "sha256": after_check["sha256"]}
        state["generatedValidated"] = True
        atomic("generated.readme", generated)
    except Failure as error:
        record_failure(error.code)
    except Exception:
        record_failure("UNEXPECTED_CONTROLLER_FAILURE")
    finally:
        operation_end = OWNER["deadline"] - CONFIG["limits"]["finalizerReserveSeconds"]
        if time.monotonic() >= operation_end:
            record_failure("WHOLE_DEADLINE")
        # Bookkeeping alone may use three seconds of the already reserved finalizer budget.
        # A separate terminal filename cannot collide with a partial state.json.next.
        arm(min(operation_end + CONFIG["limits"]["bookkeepingSeconds"],
                time.monotonic() + CONFIG["limits"]["bookkeepingSeconds"]), "BOOKKEEPING_DEADLINE")
        if FIRST is not None:
            atomic("first-failure.json", packed({"schemaVersion": 1, "actual": actual, "firstFailure": FIRST}))
        save(finished=True, filename="terminal.json")
        if time.monotonic() >= operation_end and FIRST is None:
            record_failure("WHOLE_DEADLINE")
            atomic("late-deadline.json", packed({"schemaVersion": 1, "actual": actual, "firstFailure": FIRST}))
    print("BACKEND_NAV_CONTROL_V1 " + packed({"status": "PASSED" if FIRST is None else "FAILED",
          "firstFailure": FIRST, "commands": PUBLIC_COMMANDS}).decode("utf-8").strip(), flush=True)
    return 0 if FIRST is None else 1

def ensure_temp_directory():
    path = OWN / "process-tmp"
    if not path.exists() and not path.is_symlink():
        path.mkdir(mode=0o700)
    item = path.lstat()
    need(stat.S_ISDIR(item.st_mode) and stat.S_IMODE(item.st_mode) == 0o700 and item.st_uid == os.getuid(),
         "PROCESS_TEMP_TYPE")

def check_baseline(value, actual):
    need(isinstance(value, dict) and set(value) ==
         {"schemaVersion", "actual", "qTree", "source", "freeze", "metadata", "checkout"}
         and value["schemaVersion"] == 1 and value["actual"] == actual and is_sha(value["qTree"])
         and value["source"] == CONFIG["source"] and value["freeze"] == CONFIG["freeze"]["commit"],
         "BASELINE_SCHEMA")
    metadata = value["metadata"]
    need(isinstance(metadata, dict) and set(metadata) ==
         {"head", "headFile", "refsSha256", "refsBytes", "index", "indexMode", "status", "untracked"}
         and metadata["head"] == actual["head"] and metadata["status"] == "" and metadata["untracked"] == ""
         and is_sha(metadata["refsSha256"], 64) and integer(metadata["refsBytes"])
         and 0 <= metadata["refsBytes"] <= CONFIG["limits"]["combinedCommandBytes"]
         and integer(metadata["indexMode"]) and 0 <= metadata["indexMode"] <= 0o7777, "BASELINE_METADATA_SCHEMA")
    for key in ("headFile", "index"):
        item = metadata[key]
        need(set(item) == {"bytes", "sha256", "blob"} and integer(item["bytes"])
             and 0 < item["bytes"] <= 16777216 and is_sha(item["sha256"], 64) and is_sha(item["blob"]),
             "BASELINE_FILE_IDENTITY")
    checkout = value["checkout"]
    need(isinstance(checkout, dict) and set(checkout) == {"files", "bytes", "sha256", "special", "frozenInputs"}
         and integer(checkout["files"]) and checkout["files"] > 0 and integer(checkout["bytes"])
         and checkout["bytes"] > 0 and is_sha(checkout["sha256"], 64) and checkout["frozenInputs"] == 45
         and set(checkout["special"]) == {CONFIG["readme"]["path"], CONFIG["registry"]["path"], CONFIG["workflowPath"]},
         "BASELINE_CHECKOUT_SCHEMA")
    return value

def restore_readme(original, mode):
    need(identity(original) == CONFIG["readme"]["preimage"] and mode == 0o644, "RESTORE_ORIGINAL_IDENTITY")
    path = path_in_checkout(CONFIG["readme"]["path"])
    flags = os.O_WRONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    try:
        before = path.lstat()
        need(stat.S_ISREG(before.st_mode) and before.st_nlink == 1, "RESTORE_TARGET_TYPE")
        flags |= os.O_TRUNC
    except FileNotFoundError:
        flags |= os.O_CREAT | os.O_EXCL
    fd = os.open(path, flags, mode)
    try:
        view = memoryview(original)
        while view:
            tick()
            written = os.write(fd, view)
            need(written > 0, "RESTORE_WRITE")
            view = view[written:]
        os.fchmod(fd, mode)
        os.fsync(fd)
    finally:
        os.close(fd)
    need(read_regular(path, CONFIG["limits"]["readmeBytes"]) == original
         and stat.S_IMODE(path.stat().st_mode) == mode, "RESTORE_READBACK")

def remaining_children():
    path = OWN / "children.json"
    if not path.exists() and not path.is_symlink():
        return []
    values = owned_json("children.json", 16384)
    need(isinstance(values, list) and len(values) <= 1, "CHILD_JOURNAL_SCHEMA")
    for item in values:
        need(isinstance(item, dict) and set(item) == {"pid", "pgid", "start", "kind"}
             and integer(item["pid"]) and item["pid"] > 1 and item["pgid"] == item["pid"]
             and integer(item["start"]) and item["start"] > 0
             and item["kind"] in ("git", "write", "check", "toolchain-bun", "toolchain-node"),
             "CHILD_JOURNAL_IDENTITY")
    return values

def cleanup_population():
    caps = {"owner.json": 32768, "controller.py": 131072, "config.json": 32768,
            "baseline.json": 1048576, "state.json": 131072, "terminal.json": 131072,
            "late-deadline.json": 16384, "first-failure.json": 16384, "armed.json": 16384,
            "readme.original": 65536, "generated.readme": 65536, "children.json": 16384}
    caps.update({piece["name"]: piece["bytes"] for piece in OWNER["plan"]["pieces"]})
    for name, cap in list(caps.items()):
        caps[name + ".next"] = cap
    errors = []
    unexpected = 0
    safe = []
    for item in list(OWN.iterdir()):
        tick()
        info = item.lstat()
        if item.name == "process-tmp" and stat.S_ISDIR(info.st_mode) and not stat.S_ISLNK(info.st_mode):
            if list(item.iterdir()):
                errors.append("PROCESS_TEMP_POPULATION")
                unexpected += 1
            else:
                item.rmdir()
            continue
        if item.name not in caps:
            errors.append("OWNED_POPULATION")
            unexpected += 1
            continue
        if not (stat.S_ISREG(info.st_mode) and info.st_nlink == 1 and info.st_uid == os.getuid()
                and info.st_size <= caps[item.name]):
            errors.append("OWNED_FILE_TYPE_OR_SIZE")
            unexpected += 1
            continue
        safe.append((item, info.st_dev, info.st_ino))
    safe.sort(key=lambda value: value[0].name == "owner.json")
    for path, device, inode in safe:
        tick()
        if path.name == "owner.json" and unexpected:
            continue
        now = path.lstat()
        if (now.st_dev, now.st_ino) != (device, inode):
            errors.append("OWNED_FILE_CHANGED")
            continue
        path.unlink()
    if OWN.exists() and not list(OWN.iterdir()):
        OWN.rmdir()
    helpers = ["controller.py", "config.json", *(piece["name"] for piece in OWNER["plan"]["pieces"])]
    private = ["baseline.json", "state.json", "terminal.json", "late-deadline.json", "first-failure.json", "armed.json",
               "readme.original", "generated.readme", "children.json"]
    return {"ownedPopulationRemoved": not OWN.exists(),
            "helperPayloadsRemoved": all(not (OWN / name).exists() and not (OWN / name).is_symlink() for name in helpers),
            "privateStateRemoved": all(not (OWN / name).exists() and not (OWN / name).is_symlink() for name in private),
            "unexpectedPopulationCount": unexpected, "failures": sorted(set(errors))}

def emit(receipt, readme):
    streams = [("receipt", packed(receipt))]
    if readme is not None:
        streams.append(("generated-readme", readme))
    need(sum(len(raw) for _name, raw in streams) <= CONFIG["limits"]["publicBytes"], "PUBLIC_POPULATION_SIZE")
    manifest = [{"name": name, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest(),
                 "parts": math.ceil(len(raw) / CONFIG["limits"]["framePayloadBytes"])} for name, raw in streams]
    envelope = {"schemaVersion": 1, "runId": OWNER["run"], "attempt": OWNER["attempt"], "head": OWNER["head"],
                "streams": manifest}
    lines = [b"BACKEND_NAV_PUBLIC_V1 BEGIN " + packed(envelope).rstrip(b"\n")]
    for name, raw in streams:
        for index, offset in enumerate(range(0, len(raw), CONFIG["limits"]["framePayloadBytes"])):
            item = {"stream": name, "index": index,
                    "data": base64.b64encode(raw[offset:offset + CONFIG["limits"]["framePayloadBytes"]]).decode("ascii")}
            lines.append(b"BACKEND_NAV_PUBLIC_V1 DATA " + packed(item).rstrip(b"\n"))
    lines.append(b"BACKEND_NAV_PUBLIC_V1 END " + packed(envelope).rstrip(b"\n"))
    need(all(len(line) + 1 <= CONFIG["limits"]["frameBytes"] for line in lines), "PUBLIC_FRAME_SIZE")
    wire = b"\n".join(lines) + b"\n"
    need(len(wire) <= CONFIG["limits"]["wireBytes"], "PUBLIC_WIRE_SIZE")
    tick()
    sys.stdout.buffer.write(wire)
    sys.stdout.buffer.flush()
    tick()

def finalize():
    global CURRENT_STAGE, FIRST
    actual, materialization_complete = own("finalize")
    CURRENT_STAGE = "FINALIZATION"
    state = None
    baseline = None
    baseline_raw = None
    armed = None
    generated = None
    row_delta = None
    observed_tree = None
    original = None
    observed_checkout = None
    cleanup_failures = []
    restored = {"readmeRestored": False, "trackedCheckoutEqualsQ": False,
                "trackedCheckoutEqualsAdmitted": False, "gitMetadataEqualsAdmitted": False,
                "childGroupsExited": False}
    def problem(code):
        if code not in PUBLIC_FAILURES:
            code = "UNEXPECTED_FINALIZER_FAILURE"
        if code not in cleanup_failures:
            cleanup_failures.append(code)
        record_failure(code)
    try:
        state_name = "terminal.json" if (OWN / "terminal.json").exists() else "state.json"
        if (OWN / state_name).exists():
            state = check_state(owned_json(state_name, 131072), actual)
            FIRST = check_first(state["firstFailure"])
            if state_name != "terminal.json":
                state["executionFinished"] = False
            if (OWN / "late-deadline.json").exists():
                late = owned_json("late-deadline.json", 16384)
                need(set(late) == {"schemaVersion", "actual", "firstFailure"} and late["schemaVersion"] == 1
                     and late["actual"] == actual and late["firstFailure"] ==
                     {"stage": state["stage"], "code": "WHOLE_DEADLINE"}, "LATE_DEADLINE_SCHEMA")
                if FIRST is None:
                    FIRST = check_first(late["firstFailure"])
        else:
            problem("RUN_STATE_MISSING")
    except Failure as error:
        problem(error.code)
    except Exception:
        problem("RUN_STATE_SCHEMA")
    try:
        if (OWN / "first-failure.json").exists():
            failure_record = owned_json("first-failure.json", 16384)
            need(set(failure_record) == {"schemaVersion", "actual", "firstFailure"}
                 and failure_record["schemaVersion"] == 1 and failure_record["actual"] == actual,
                 "FIRST_FAILURE_RECORD_SCHEMA")
            original_failure = check_first(failure_record["firstFailure"])
            need(original_failure is not None and (state is None or state["firstFailure"] is None
                 or state["firstFailure"] == original_failure), "FIRST_FAILURE_RECORD_IDENTITY")
            FIRST = original_failure
    except Failure as error:
        problem(error.code)
    except Exception:
        problem("FIRST_FAILURE_RECORD_SCHEMA")
    producer_outcome = os.environ.get("BACKEND_PRODUCER_OUTCOME")
    if producer_outcome not in ("success", "failure", "cancelled", "skipped"):
        producer_outcome = "unavailable"
        problem("PRODUCER_STEP_OUTCOME_MISSING")
    elif producer_outcome != "success":
        problem("PRODUCER_STEP_NOT_SUCCESSFUL")
    if not materialization_complete:
        problem("MATERIALIZATION_INCOMPLETE")
    if state is not None and not state["executionFinished"]:
        problem("RUN_NOT_FINISHED")
    try:
        arm(FINALIZER_CLOCK["deadline"] - 15, "FINALIZER_VERIFICATION_DEADLINE")
    except Failure as error:
        problem(error.code)
    try:
        for item in remaining_children():
            stop_group(item)
        restored["childGroupsExited"] = True
        journal([])
    except Failure as error:
        problem(error.code)
    except Exception:
        problem("CHILD_CLEANUP_FAILED")
    try:
        ensure_temp_directory()
        observed_tree = graph(actual)
    except Failure as error:
        problem(error.code)
    except Exception:
        problem("GRAPH_FINALIZATION_FAILED")
    try:
        if (OWN / "baseline.json").exists():
            baseline_raw = read_regular(OWN / "baseline.json", 1048576)
            baseline = check_baseline(strict_json(baseline_raw), actual)
            if observed_tree is not None:
                need(baseline["qTree"] == observed_tree, "BASELINE_TREE_BINDING")
        if (OWN / "armed.json").exists():
            need(baseline is not None, "ARMED_WITHOUT_BASELINE")
            candidate = owned_json("armed.json", 16384)
            expected = arm_record(actual, baseline_raw,
                baseline["checkout"]["special"][CONFIG["readme"]["path"]]["physicalMode"])
            need(candidate == expected and expected["physicalMode"] == 0o644, "ARM_IDENTITY")
            armed = candidate
        elif state is not None and (state["commands"] or state["generatedValidated"]):
            problem("COMMAND_WITHOUT_ARM")
    except Failure as error:
        problem(error.code)
    except Exception:
        problem("BASELINE_SCHEMA")
    CURRENT_STAGE = "RESTORATION"
    try:
        original = git(["show", actual["head"] + ":" + CONFIG["readme"]["path"]])[0:CONFIG["limits"]["readmeBytes"] + 1]
        need(identity(original) == CONFIG["readme"]["preimage"], "RESTORE_GIT_PREIMAGE")
        if armed is not None:
            try:
                need(read_regular(OWN / "readme.original", CONFIG["limits"]["readmeBytes"]) == original,
                     "RESTORE_BACKUP_CHANGED")
            except Failure as error:
                problem(error.code)
            except Exception:
                problem("RESTORE_BACKUP_CHANGED")
            try:
                if (state is not None and state["admitted"] and state["generatedValidated"] and state["executionFinished"]
                    and state["firstFailure"] is None and commands_pass(state["commands"])):
                    candidate = read_regular(OWN / "generated.readme", CONFIG["limits"]["readmeBytes"])
                    need(identity(candidate) == state["generated"], "GENERATED_CAPTURE_IDENTITY")
                    need(read_regular(path_in_checkout(CONFIG["readme"]["path"]), CONFIG["limits"]["readmeBytes"]) == candidate,
                         "GENERATED_WORKTREE_IDENTITY")
                    delta = readme_inverse(original, candidate)
                    need(delta == state["rowDelta"], "GENERATED_DELTA_IDENTITY")
                    generated, row_delta = candidate, delta
            except Failure as error:
                problem(error.code)
            except Exception:
                problem("GENERATED_CAPTURE_INVALID")
            restore_readme(original, armed["physicalMode"])
            restored["readmeRestored"] = True
        else:
            need(read_regular(path_in_checkout(CONFIG["readme"]["path"]), CONFIG["limits"]["readmeBytes"]) == original,
                 "UNARMED_README_CHANGED")
            restored["readmeRestored"] = True
    except Failure as error:
        problem(error.code)
    except Exception:
        problem("README_RESTORATION_FAILED")
    try:
        if observed_tree is None:
            observed_tree = git(["rev-parse", actual["head"] + "^{tree}"]).decode("ascii").strip()
        need(is_sha(observed_tree), "FINAL_TREE_IDENTITY")
        observed_checkout = checkout_snapshot(tree_entries(observed_tree))
        restored["trackedCheckoutEqualsQ"] = True
        if baseline is not None:
            need(observed_checkout == baseline["checkout"], "RESTORED_CHECKOUT_CHANGED")
            restored["trackedCheckoutEqualsAdmitted"] = True
        else:
            problem("BASELINE_MISSING")
        metadata = git_metadata()
        if baseline is not None:
            metadata_equal(baseline["metadata"], metadata)
            restored["gitMetadataEqualsAdmitted"] = True
        need(not remaining_children(), "CHILD_JOURNAL_NOT_EMPTY")
    except Failure as error:
        problem(error.code)
    except Exception:
        problem("CHECKOUT_FINALIZATION_FAILED")
    try:
        arm(FINALIZER_CLOCK["deadline"] - 5, "CLEANUP_DEADLINE")
        # If verification used its budget, only owned-process cleanup and the pinned
        # README restoration remain allowed here; no generator or Git command runs.
        if not restored["childGroupsExited"]:
            try:
                for item in remaining_children():
                    stop_group(item)
                restored["childGroupsExited"] = True
            except Failure as error:
                problem(error.code)
            except Exception:
                problem("CHILD_CLEANUP_FAILED")
        if not restored["readmeRestored"]:
            try:
                if (OWN / "armed.json").exists():
                    fallback_raw = read_regular(OWN / "baseline.json", 1048576)
                    fallback_base = check_baseline(strict_json(fallback_raw), actual)
                    fallback_arm = owned_json("armed.json", 16384)
                    expected = arm_record(actual, fallback_raw,
                        fallback_base["checkout"]["special"][CONFIG["readme"]["path"]]["physicalMode"])
                    need(fallback_arm == expected and expected["physicalMode"] == 0o644, "ARM_IDENTITY")
                    fallback_original = read_regular(OWN / "readme.original", CONFIG["limits"]["readmeBytes"])
                    need(identity(fallback_original) == CONFIG["readme"]["preimage"], "RESTORE_ORIGINAL_IDENTITY")
                    restore_readme(fallback_original, 0o644)
                    restored["readmeRestored"] = True
            except Failure as error:
                problem(error.code)
            except Exception:
                problem("README_RESTORATION_FAILED")
        cleanup = cleanup_population()
        for code in cleanup["failures"]:
            problem(code)
        if not (cleanup["ownedPopulationRemoved"] and cleanup["helperPayloadsRemoved"]
                and cleanup["privateStateRemoved"]):
            problem("OWNED_CLEANUP_INCOMPLETE")
    except Failure as error:
        problem(error.code)
        cleanup = {"ownedPopulationRemoved": False, "helperPayloadsRemoved": False,
                   "privateStateRemoved": False, "unexpectedPopulationCount": None}
    except Exception:
        problem("OWNED_CLEANUP_FAILED")
        cleanup = {"ownedPopulationRemoved": False, "helperPayloadsRemoved": False,
                   "privateStateRemoved": False, "unexpectedPopulationCount": None}
    CURRENT_STAGE = "PUBLIC_PROJECTION"
    arm(FINALIZER_CLOCK["deadline"], "PUBLIC_PROJECTION_DEADLINE")
    operation_passed = (state is not None and state["admitted"] and state["executionFinished"]
        and state["registryInverse"] and state["generatedValidated"] and state["firstFailure"] is None
        and commands_pass(state["commands"]) and generated is not None)
    if not operation_passed and FIRST is None:
        record_failure("PRODUCER_NOT_QUALIFIED")
    restoration_passed = (all(restored.values()) and cleanup["ownedPopulationRemoved"]
        and cleanup["helperPayloadsRemoved"] and cleanup["privateStateRemoved"] and not cleanup_failures)
    passed = operation_passed and restoration_passed and materialization_complete and FIRST is None
    if not operation_passed:
        generated = None
        row_delta = None
    receipt = {"schemaVersion": 1, "scope": "FROZEN_BACKEND_README_PRODUCTION_ONLY",
        "status": "BOUNDED_PRODUCER_AND_RESTORATION_PASSED" if passed else "FAILED",
        "repository": CONFIG["repository"], "actual": actual, "producerStepOutcome": producer_outcome,
        "runtime": state["runtime"] if state is not None else None,
        "source": CONFIG["source"], "freeze": {"commit": CONFIG["freeze"]["commit"], "tree": CONFIG["freeze"]["tree"],
                                             "companion": CONFIG["freeze"]["companion"]},
        "controls": {"controller": OWNER["plan"]["controller"], "config": OWNER["plan"]["config"],
                     "planSha256": sys.argv[4], "materializationComplete": materialization_complete},
        "workflow": observed_checkout["special"][CONFIG["workflowPath"]] if observed_checkout is not None else None,
        "expectedSourceInputs": CONFIG["sourceInputs"], "expectedSourceInputCount": 45, "expectedWorkspaceAliases": 34,
        "sourceAdmissionPassed": bool(state is not None and state["admitted"]),
        "restoredCheckoutFrozenInputCount": observed_checkout["frozenInputs"] if observed_checkout is not None else None,
        "expectedToolchain": CONFIG["toolchain"],
        "observedToolchain": state["toolchain"] if state is not None else None,
        "commands": state["commands"] if state is not None else [],
        "commandArguments": CONFIG["commands"],
        "registryWholeInverse": bool(state is not None and state["registryInverse"]),
        "originalReadme": CONFIG["readme"]["preimage"],
        "generatedReadme": identity(generated) if generated is not None else None,
        "generatedRowDelta": row_delta, "producerPassed": bool(operation_passed),
        "firstFailure": FIRST, "restorationPassed": bool(restoration_passed),
        "restoration": {**restored, **cleanup, "failures": cleanup_failures},
        "limits": CONFIG["limits"],
        "elapsedMs": round((time.monotonic() - OWNER["started"]) * 1000),
        "finalizerElapsedMs": round((time.monotonic() - FINALIZER_CLOCK["started"]) * 1000),
        "publicReadmeAvailable": generated is not None,
        "workingRefMoved": False, "productCompositionPerformed": False,
        "heavyFinalQualification": False, "humanApprovalClaimed": False}
    check_first(receipt["firstFailure"])
    emit(receipt, generated)
    return 0 if passed else 1

PUBLIC_FAILURES = frozenset(["API_COMMIT_BINDING","API_ENCODING","API_JOB_BINDING","API_JOB_POPULATION","API_JOB_REBINDING","API_METADATA_DEADLINE","API_REQUEST_DEADLINE","API_REQUEST_FAILED","API_RESPONSE","API_RESPONSE_SIZE","API_ROUTE_OR_TOKEN","API_RUN_BINDING","ARMED_WITHOUT_BASELINE","ARM_IDENTITY","BASELINE_CHECKOUT_SCHEMA","BASELINE_FILE_IDENTITY","BASELINE_METADATA_SCHEMA","BASELINE_MISSING","BASELINE_SCHEMA","BASELINE_TREE_BINDING","BOOKKEEPING_DEADLINE","CANCELLED","CHECKOUT_FINALIZATION_FAILED","CHECKOUT_HEAD","CHECK_CHANGED_CHECKOUT","CHECK_CHANGED_README","CHILD_CLEANUP_FAILED","CHILD_JOURNAL_IDENTITY","CHILD_JOURNAL_NOT_EMPTY","CHILD_JOURNAL_SCHEMA","CHILD_SESSION","CHILD_START_IDENTITY","CLEANUP_DEADLINE","COMMAND_DEADLINE","COMMAND_EXIT","COMMAND_INTERNAL","COMMAND_OUTPUT_LIMIT","COMMAND_RECORD_POPULATION","COMMAND_RECORD_SCHEMA","COMMAND_TIMEOUT","COMMAND_WITHOUT_ARM","CONFIG_IDENTITY","CONTROL_ARGUMENTS","CONTROL_MODE","CONTROL_PAYLOAD_IDENTITY","DEADLINE_EXPIRED","FILE_CHANGED_DURING_READ","FILE_SIZE","FILE_TYPE_OR_SIZE","FINALIZER_BOOTSTRAP_DEADLINE","FINALIZER_CLOCK_IDENTITY","FINALIZER_CLOCK_SCHEMA","FINALIZER_PAYLOADS","FINALIZER_VERIFICATION_DEADLINE","FINAL_TREE_IDENTITY","FIRST_FAILURE_RECORD_IDENTITY","FIRST_FAILURE_RECORD_SCHEMA","FIRST_FAILURE_SCHEMA","FREEZE_PARENT","FREEZE_TREE","GENERATED_CAPTURE_IDENTITY","GENERATED_CAPTURE_INVALID","GENERATED_DELTA_IDENTITY","GENERATED_TRACKED_POPULATION","GENERATED_WORKTREE_IDENTITY","GIT_METADATA_CHANGED","GRAPH_FINALIZATION_FAILED","HEAD_FORMAT","HEAD_IDENTITY","INPUT_MODE_CHANGED","INPUT_PIN_CHANGED","INPUT_POPULATION","JSON_DUPLICATE_KEY","JSON_INVALID","JSON_NONFINITE","LATE_DEADLINE_SCHEMA","LINUX_REQUIRED","MATERIALIZATION_INCOMPLETE","OWNED_CLEANUP_FAILED","OWNED_CLEANUP_INCOMPLETE","OWNED_DIRECTORY","OWNED_DIRECTORY_MODE","OWNED_FILE_CHANGED","OWNED_FILE_TYPE_OR_SIZE","OWNED_NAME","OWNED_POPULATION","OWNED_TARGET_TYPE","OWNED_TEMP_EXISTS","OWNED_WRITE","OWNER_CLOCK","OWNER_IDENTITY","OWNER_SCHEMA","PARTS_SCHEMA","PART_BYTES","PART_IDENTITY","PART_NAME","PART_ORDER","PART_PLAN_HASH","PLAN_IDENTITY","PLAN_SCHEMA","PROCESS_GROUP_NOT_EXITED","PROCESS_ID_REUSED","PROCESS_OWNERSHIP","PROCESS_TEMP_POPULATION","PROCESS_TEMP_TYPE","PRODUCER_NOT_QUALIFIED","PRODUCER_STEP_NOT_SUCCESSFUL","PRODUCER_STEP_OUTCOME_MISSING","PUBLIC_FRAME_SIZE","PUBLIC_POPULATION_SIZE","PUBLIC_PROJECTION_DEADLINE","PUBLIC_WIRE_SIZE","PYTHON_VERSION","Q_PARENT","Q_TREE","Q_TREE_FORMAT","Q_WRITER_POPULATION","README_LINE_POPULATION","README_OUTPUT_SIZE","README_PREIMAGE","README_RESTORATION_FAILED","README_ROW_DELTA","README_ROW_SIZE","README_WHOLE_INVERSE","REAL_GIT_DIRECTORY","REAL_INDEX_PATH","REGISTRY_POSTIMAGE","REGISTRY_TARGET","REGISTRY_WHOLE_INVERSE","REPOSITORY_IDENTITY","RESTORED_CHECKOUT_CHANGED","RESTORE_BACKUP_CHANGED","RESTORE_GIT_PREIMAGE","RESTORE_ORIGINAL_IDENTITY","RESTORE_READBACK","RESTORE_TARGET_TYPE","RESTORE_WRITE","RUN_IDENTITY","RUN_METADATA_SCHEMA","RUN_NOT_FINISHED","RUN_STATE_MISSING","RUN_STATE_SCHEMA","R_PARENT","R_TREE","R_WRITER_POPULATION","SINGLE_INVOCATION","SOURCE_NOT_CLEAN","SPECIAL_PATH_POPULATION","TOOLCHAIN_PYTHON","TOOLCHAIN_SCHEMA","TOOLCHAIN_VERSION","TRACKED_BYTES_CHANGED","TRACKED_FILE_CHANGED","TRACKED_FILE_GREW","TRACKED_FILE_MODE","TRACKED_FILE_RACE","TRACKED_PARENT","TRACKED_PATH","TRACKED_SYMLINK_MODE","TREE_DIRECTORY","TREE_DUPLICATE_PATH","TREE_ENTRY","TREE_ENTRY_KIND","TREE_IDENTITY","UNARMED_README_CHANGED","UNEXPECTED_BOOT_FAILURE","UNEXPECTED_CONTROLLER_FAILURE","UNEXPECTED_FINALIZER_FAILURE","WHOLE_DEADLINE","WORKFLOW_ENVIRONMENT","WORKSPACE_ALIAS_BINDING"])

if __name__ == "__main__":
    try:
        need(len(sys.argv) >= 2 and sys.argv[1] in ("run", "finalize"), "CONTROL_MODE")
        result = run() if sys.argv[1] == "run" else finalize()
    except Failure as error:
        code = error.code if error.code in PUBLIC_FAILURES else "UNEXPECTED_FINALIZER_FAILURE"
        first = FIRST if FIRST is not None else {"code": code, "stage": CURRENT_STAGE}
        print("BACKEND_NAV_BOOT_FAILURE_V1 " + json.dumps({"firstFailure": first, "failureCode": code},
              sort_keys=True, separators=(",", ":")), flush=True)
        result = 2
    except Exception:
        first = FIRST if FIRST is not None else {"code": "UNEXPECTED_BOOT_FAILURE", "stage": CURRENT_STAGE}
        print("BACKEND_NAV_BOOT_FAILURE_V1 " + json.dumps({"firstFailure": first,
              "failureCode": "UNEXPECTED_BOOT_FAILURE"}, sort_keys=True, separators=(",", ":")), flush=True)
        result = 2
    sys.exit(result)
