#!/usr/bin/env python3
"""Read two immutable existing diagnostic ZIPs; never execute their contents."""
import base64
from contextlib import contextmanager
import hashlib
import io
import json
import math
import os
from pathlib import Path, PurePosixPath
import re
import shutil
import signal
import stat
import struct
import subprocess
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
import zipfile

PROTOCOL = "MODULAR_ARTIFACT_DIAGNOSTIC_V1"
HERE = Path(__file__).resolve().parent
PUBLIC = HERE / "public"
STATE = HERE / "control-state.json"
R = None
C = None
S = None
CURRENT = "bootstrap"
META_DEADLINE = None
ACTIVE_DEADLINE = None

class Rejected(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)

def need(value, code):
    if not value:
        raise Rejected(code)

def now():
    return time.monotonic()

def bounded(deadline, code="DEADLINE"):
    need(now() < deadline, code)
    if S is not None:
        need(now() < S["deadline"], "CONTROLLER_DEADLINE")


@contextmanager
def absolute_phase(deadline, code):
    effective = min(deadline, S["deadline"] if S is not None else deadline,
                    ACTIVE_DEADLINE if ACTIVE_DEADLINE is not None else deadline)
    need(now() < effective, code)
    previous_handler = signal.getsignal(signal.SIGALRM)
    previous_remaining, previous_interval = signal.getitimer(signal.ITIMER_REAL)
    previous_deadline = now() + previous_remaining if previous_remaining > 0 else None
    def expire(_signum, _frame):
        raise Rejected(code)
    signal.signal(signal.SIGALRM, expire)
    signal.setitimer(signal.ITIMER_REAL, max(0.000001, effective - now()))
    propagating = False
    try:
        yield
    except BaseException:
        propagating = True
        raise
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        signal.signal(signal.SIGALRM, previous_handler)
        if previous_deadline is not None and previous_deadline > now():
            signal.setitimer(signal.ITIMER_REAL, max(0.000001, previous_deadline - now()), previous_interval)
        elif previous_deadline is not None and not propagating:
            raise Rejected("CONTROLLER_ABSOLUTE_DEADLINE")

def pairs(items):
    value = {}
    for key, item in items:
        need(key not in value, "DUPLICATE_JSON_KEY")
        value[key] = item
    return value

def finite_float(value):
    parsed = float(value)
    need(math.isfinite(parsed), "NONFINITE_JSON")
    return parsed

def strict(data):
    return json.loads(data.decode("utf-8", errors="strict"), object_pairs_hook=pairs, parse_float=finite_float,
                      parse_constant=lambda _: (_ for _ in ()).throw(Rejected("NONFINITE_JSON")))

def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=True, allow_nan=False,
                       separators=(",", ":")) + "\n").encode("utf-8")

def sha(data):
    return hashlib.sha256(data).hexdigest()

def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()

def regular(file, mode=0o600):
    info = file.lstat()
    need(stat.S_ISREG(info.st_mode) and not file.is_symlink(), "OWNED_FILE_KIND")
    need(stat.S_IMODE(info.st_mode) == mode, "OWNED_FILE_MODE")
    return info

def read_owned(name, maximum):
    file = HERE / name
    need(file.parent == HERE, "OWNED_FILE_PATH")
    info = regular(file)
    need(info.st_size <= maximum, "OWNED_FILE_SIZE")
    return file.read_bytes()

def write_owned(file, value, exclusive=False):
    data = encoded(value)
    need(file.parent in (HERE, PUBLIC), "OWNED_WRITE_PATH")
    mode = "xb" if exclusive else "wb"
    if file.exists():
        regular(file)
    with file.open(mode) as output:
        os.fchmod(output.fileno(), 0o600)
        output.write(data)
    return data

def safe_error(error):
    if isinstance(error, Rejected):
        code = error.code
    else:
        kind = type(error).__name__
        code = "CONTROLLER_" + (kind.upper() if re.fullmatch(r"[A-Za-z]{1,60}", kind) else "ERROR")
    frames = []
    for frame in traceback.extract_tb(error.__traceback__):
        if Path(frame.filename).name == "diagnose.py":
            frames.append({"file": "diagnose.py", "line": frame.lineno})
    return {"stage": CURRENT, "code": code, "sourceFrames": frames[-8:]}

def remember(error):
    record = safe_error(error)
    if S is not None:
        S["firstFailure"] = S.get("firstFailure") or record
        S.setdefault("failures", []).append(record)
        write_owned(STATE, S)
    return record

def env_ids():
    run = os.environ.get("GITHUB_RUN_ID", "")
    attempt = os.environ.get("GITHUB_RUN_ATTEMPT", "")
    q = os.environ.get("GITHUB_SHA", "")
    need(re.fullmatch(r"[1-9][0-9]*", run) and re.fullmatch(r"[1-9][0-9]*", attempt), "RUN_ID")
    need(re.fullmatch(r"[a-f0-9]{40}", q), "Q_ID")
    return {"run": int(run), "attempt": int(attempt), "qualification": q}

def own():
    identity = env_ids()
    temporary = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    expected = temporary / ("modular-artifact-diagnostic-" + str(identity["run"]) + "-" + str(identity["attempt"]))
    need(HERE == expected and HERE.is_dir() and not HERE.is_symlink(), "OWNED_DIRECTORY")
    need(stat.S_IMODE(HERE.stat().st_mode) == 0o700, "OWNED_DIRECTORY_MODE")
    owner = strict(read_owned("owner.json", 4096))
    need(set(owner) == {"identity", "repository", "planSha256", "started", "deadline"}
         and owner["identity"] == identity and owner["repository"] == "gustavomhss/hugr-orchestra", "OWNERSHIP")
    need(type(owner["started"]) in (int, float) and type(owner["deadline"]) in (int, float)
         and math.isfinite(owner["started"]) and math.isfinite(owner["deadline"])
         and 0 <= owner["started"] <= now() and owner["deadline"] == owner["started"] + 300, "OWNED_ABSOLUTE_CLOCK")
    plan_bytes = read_owned("plan.json", 65536)
    need(sha(plan_bytes) == owner["planSha256"], "PLAN_HASH")
    plan = strict(plan_bytes)
    need(plan["format"] == 1 and len(plan["files"]) == 2 and {x["name"] for x in plan["files"]} == {"diagnose.py", "runtime.json"}, "PLAN_FORMAT")
    for item in plan["files"]:
        need(item["name"] in ("diagnose.py", "runtime.json"), "PAYLOAD_NAME")
        data = read_owned(item["name"], 262144)
        need(len(data) == item["bytes"] and sha(data) == item["sha256"] and blob(data) == item["blob"], "PAYLOAD_IDENTITY")
    need(PUBLIC.is_dir() and not PUBLIC.is_symlink() and stat.S_IMODE(PUBLIC.stat().st_mode) == 0o700, "PUBLIC_DIRECTORY")
    return owner, plan

def git(args, timeout=15):
    result = subprocess.run(["git", "--no-optional-locks", "--no-replace-objects", "-C", R["root"], *args],
                            stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                            timeout=timeout, check=False)
    need(result.returncode == 0, "GIT_METADATA_FAILED")
    need(len(result.stdout) <= 8 * 1024 * 1024, "GIT_METADATA_SIZE")
    return result.stdout

def git_text(args):
    return git(args).decode("utf-8", errors="strict").strip()

def tracked():
    root = Path(R["root"])
    head = git_text(["rev-parse", "HEAD"])
    need(head == env_ids()["qualification"], "CHECKOUT_HEAD")
    tree = git_text(["rev-parse", "HEAD^{tree}"])
    records = git(["ls-tree", "-r", "-z", "--full-tree", "HEAD"]).split(b"\0")
    entries = []
    for row in records:
        if not row:
            continue
        header, raw_path = row.split(b"\t", 1)
        mode, kind, object_id = header.decode("ascii").split(" ")
        name = raw_path.decode("utf-8", errors="strict")
        need(kind == "blob" and mode in ("100644", "100755", "120000"), "TRACKED_ENTRY_KIND")
        need(name and not name.startswith("/") and "\\" not in name and all(x not in ("", ".", "..") for x in name.split("/")), "TRACKED_PATH")
        file = root / name
        info = file.lstat()
        need(file.parent.resolve(strict=True) == file.parent, "TRACKED_PARENT")
        if mode == "120000":
            need(stat.S_ISLNK(info.st_mode), "TRACKED_LINK")
            data = os.fsencode(os.readlink(file))
            measured = blob(data)
        else:
            need(stat.S_ISREG(info.st_mode) and not file.is_symlink(), "TRACKED_REGULAR")
            need((info.st_mode & 0o111) == (0o111 if mode == "100755" else 0), "TRACKED_MODE")
            digest = hashlib.sha1(b"blob " + str(info.st_size).encode("ascii") + b"\0")
            count = 0
            with file.open("rb") as stream:
                while True:
                    part = stream.read(1024 * 1024)
                    if not part:
                        break
                    digest.update(part)
                    count += len(part)
            after = file.lstat()
            need((info.st_size, info.st_mtime_ns, info.st_ino) == (after.st_size, after.st_mtime_ns, after.st_ino)
                 and count == info.st_size, "TRACKED_READ_CHANGED")
            measured = digest.hexdigest()
        need(measured == object_id, "TRACKED_BYTES_CHANGED")
        entries.append((mode, object_id, name))
    index = []
    for row in git(["ls-files", "--stage", "-z"]).split(b"\0"):
        if not row:
            continue
        header, raw_path = row.split(b"\t", 1)
        mode, object_id, stage = header.decode("ascii").split(" ")
        need(stage == "0", "INDEX_MERGE")
        index.append((mode, object_id, raw_path.decode("utf-8", errors="strict")))
    need(sorted(index) == sorted(entries), "INDEX_ENTRIES_CHANGED")
    need(git(["ls-files", "--others", "--exclude-standard", "-z"]) == b"", "UNTRACKED_CHECKOUT_FILES")
    return {"head": head, "tree": tree, "trackedFiles": len(entries), "allTrackedBytesAndModesVerified": True,
            "indexEntriesEqualHead": True, "untrackedFilesAbsent": True}

def bind():
    global R, C
    owner, plan = own()
    R = strict(read_owned("runtime.json", 65536))
    root = Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True)
    R["root"] = str(root)
    need(root != HERE and root not in HERE.parents and HERE not in root.parents, "TEMP_SOURCE_SEPARATION")
    need(sys.platform == "linux" and sys.version_info[:2] == (3, 12), "REVIEWED_RUNTIME")
    need(os.environ.get("RUNNER_OS") == "Linux" and os.environ.get("CI") == "true", "ACTIONS_LINUX")
    need(os.environ.get("GITHUB_REPOSITORY") == R["repository"], "REPOSITORY")
    need(os.environ.get("GITHUB_EVENT_NAME") == "push", "EVENT")
    need(os.environ.get("GITHUB_REF") == "refs/heads/" + R["branch"], "BRANCH")
    q = env_ids()["qualification"]
    need(os.environ.get("GITHUB_WORKFLOW_SHA") == q, "WORKFLOW_SHA")
    need(os.environ.get("GITHUB_WORKFLOW_REF") == R["repository"] + "/" + R["workflow"] + "@refs/heads/" + R["branch"], "WORKFLOW_REF")
    need(os.environ.get("GITHUB_JOB") == "artifact-diagnostic", "JOB_NAME")
    for key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"):
        need(key not in os.environ, "INHERITED_GIT_OVERRIDE")
    event = strict(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())
    need(event.get("after") == q and event.get("deleted") is False and event.get("ref") == "refs/heads/" + R["branch"], "PUSH_IDENTITY")
    need(event.get("repository", {}).get("full_name") == R["repository"] and event["repository"].get("id") == R["repositoryId"], "PUSH_REPOSITORY")
    need(git_text(["rev-list", "--parents", "-n", "1", q]).split() == [q, R["freeze"]], "Q_PARENT")
    need(git_text(["rev-list", "--parents", "-n", "1", R["freeze"]]).split() == [R["freeze"], R["product"]], "FREEZE_PARENT")
    need(git_text(["rev-parse", R["freeze"] + "^{tree}"]) == R["freezeTree"], "FREEZE_TREE")
    need(git_text(["rev-parse", R["product"] + "^{tree}"]) == R["productTree"], "PRODUCT_TREE")
    changed = git(["diff-tree", "--no-commit-id", "--name-status", "-r", "-z", R["freeze"], q]).split(b"\0")
    need(changed == [b"A", R["workflow"].encode(), b""], "Q_SINGLE_WRITER")
    writer = git(["ls-tree", "-z", q, "--", R["workflow"]]).split(b"\0")
    need(len(writer) == 2 and writer[1] == b"" and writer[0].split(b"\t", 1)[0].startswith(b"100644 blob ")
         and writer[0].split(b"\t", 1)[1] == R["workflow"].encode(), "Q_WRITER_MODE")
    frozen_changes = git(["diff-tree", "--no-commit-id", "--name-only", "-r", "-z", R["product"], R["freeze"]]).split(b"\0")
    need(sorted(x.decode() for x in frozen_changes if x) == sorted([R["central"]["path"], R["companion"]["path"]]), "FREEZE_TWO_DOCUMENTS")
    for pin in (R["central"], R["companion"], R["agents"]):
        data = (root / pin["path"]).read_bytes()
        need(blob(data) == pin["blob"] and sha(data) == pin["sha256"] and len(data) == pin["bytes"], "AUTHORITY_DOCUMENT")
    C = strict((root / R["companion"]["path"]).read_bytes())
    need(C["branch"] == R["branch"] and C["writers"] == [{"path": R["workflow"], "mode": "100644", "operation": "add"}], "CONTRACT_WRITER")
    workflow = (root / R["workflow"]).read_text(encoding="utf-8")
    match = re.findall(r'^\s+PLAN_B64 = "([A-Za-z0-9+/=]+)"$', workflow, re.M)
    need(len(match) == 1 and base64.b64decode(match[0], validate=True) == read_owned("plan.json", 65536), "ACTUAL_WORKFLOW_PLAN")
    literal_parts = re.findall(r'^\s+PART_NAME = "([0-9]{4}\.b64)"\n\s+PART_DATA = "([A-Za-z0-9+/=]+)"$', workflow, re.M)
    need([x[0] for x in literal_parts] == [x["name"] for x in plan["parts"]], "ACTUAL_WORKFLOW_PARTS")
    for pair, expected in zip(literal_parts, plan["parts"]):
        data = pair[1].encode("ascii")
        need(len(data) == expected["bytes"] and sha(data) == expected["sha256"], "ACTUAL_PART_IDENTITY")
        file = HERE / "parts" / pair[0]
        regular(file)
        need(file.read_bytes() == data, "PART_FILE_IDENTITY")
    return tracked()

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None

def request(url, headers, deadline, maximum, redirect=False):
    bounded(deadline, "HTTP_DEADLINE")
    with absolute_phase(deadline, "HTTP_ABSOLUTE_DEADLINE"):
        opener = urllib.request.build_opener(NoRedirect())
        try:
            response = opener.open(urllib.request.Request(url, headers=headers, method="GET"),
                                   timeout=max(0.1, min(15, deadline - now())))
        except urllib.error.HTTPError as error:
            if redirect and error.code == 302:
                locations = error.headers.get_all("Location", [])
                error.close()
                need(len(locations) == 1, "ARTIFACT_REDIRECT_COUNT")
                bounded(deadline, "HTTP_DEADLINE")
                return locations[0]
            error.close()
            raise Rejected("HTTP_STATUS_REJECTED")
        with response:
            need(response.status == 200, "HTTP_STATUS")
            need(response.headers.get("Content-Encoding", "identity").lower() == "identity", "HTTP_ENCODING")
            length = response.headers.get("Content-Length")
            if length is not None:
                need(re.fullmatch(r"[0-9]+", length) and int(length) <= maximum, "HTTP_DECLARED_SIZE")
            chunks = []
            total = 0
            while True:
                bounded(deadline, "HTTP_BODY_DEADLINE")
                data = response.read(min(65536, maximum - total + 1))
                if not data:
                    break
                total += len(data)
                need(total <= maximum, "HTTP_BODY_SIZE")
                chunks.append(data)
            bounded(deadline, "HTTP_COMPLETE_DEADLINE")
            return b"".join(chunks)

def api(route, deadline):
    need(re.fullmatch(r"[A-Za-z0-9_./?=&-]+", route) and not route.startswith("/") and ".." not in route, "API_ROUTE")
    token = os.environ.get("GH_TOKEN", "")
    need(token, "API_CREDENTIAL_MISSING")
    headers = {"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
               "X-GitHub-Api-Version": "2022-11-28", "Accept-Encoding": "identity"}
    body = request("https://api.github.com/repos/" + R["repository"] + "/" + route, headers, min(deadline, META_DEADLINE), 2097152)
    return strict(body)

def current_api():
    identity = env_ids()
    run = api("actions/runs/" + str(identity["run"]) + "/attempts/" + str(identity["attempt"]), META_DEADLINE)
    need(run["id"] == identity["run"] and run["run_attempt"] == identity["attempt"] and run["head_sha"] == identity["qualification"], "CURRENT_RUN")
    need(run["event"] == "push" and run["head_branch"] == R["branch"] and run["path"] == R["workflow"], "CURRENT_RUN_SOURCE")
    need(run["repository"]["id"] == R["repositoryId"] and run["repository"]["full_name"] == R["repository"], "CURRENT_RUN_REPOSITORY")
    page = api("actions/runs/" + str(identity["run"]) + "/attempts/" + str(identity["attempt"]) + "/jobs?per_page=100", META_DEADLINE)
    jobs = [x for x in page["jobs"] if x["name"] == "artifact-diagnostic"]
    need(page["total_count"] == len(page["jobs"]) and len(jobs) == 1, "CURRENT_JOB_COUNT")
    job = jobs[0]
    need(job["run_id"] == identity["run"] and job["run_attempt"] == identity["attempt"] and job["head_sha"] == identity["qualification"], "CURRENT_JOB")
    commit = api("git/commits/" + identity["qualification"], META_DEADLINE)
    need([p["sha"] for p in commit["parents"]] == [R["freeze"]], "CURRENT_API_PARENT")
    need(commit["tree"]["sha"] == S["before"]["tree"], "CURRENT_API_TREE")
    return {**identity, "job": job["id"], "product": R["product"], "authorityFreeze": R["freeze"], "repository": R["repository"]}

def artifact_metadata(target):
    global CURRENT
    inp = target["input"]
    CURRENT = target["id"] + ":metadata"
    began = now()
    phase_deadline = began + target["phaseBudgetMs"] / 1000
    deadline = min(began + target["metadataBudgetMs"] / 1000, phase_deadline, META_DEADLINE)
    with absolute_phase(deadline, "METADATA_ABSOLUTE_DEADLINE"):
        run = api("actions/runs/" + str(inp["run"]) + "/attempts/" + str(inp["attempt"]), deadline)
        need(run["id"] == inp["run"] and run["run_attempt"] == inp["attempt"] and run["head_sha"] == inp["head"], "ORIGINAL_RUN")
        need(run["status"] == "completed" and run["conclusion"] == "failure" and run["event"] == "push", "ORIGINAL_RUN_FAILURE")
        need(run["head_branch"] == inp["branch"] and run["path"] == inp["workflowPath"], "ORIGINAL_WORKFLOW")
        need(run["repository"]["id"] == R["repositoryId"] and run["repository"]["full_name"] == R["repository"], "ORIGINAL_REPOSITORY")
        job = api("actions/jobs/" + str(inp["job"]), deadline)
        need(job["id"] == inp["job"] and job["run_id"] == inp["run"] and job["run_attempt"] == inp["attempt"], "ORIGINAL_JOB")
        need(job["head_sha"] == inp["head"] and job["status"] == "completed" and job["conclusion"] == "failure", "ORIGINAL_JOB_SOURCE")
        commit = api("git/commits/" + inp["head"], deadline)
        need([p["sha"] for p in commit["parents"]] == [R["product"]], "ORIGINAL_Q_PARENT")
        expected = inp["artifact"]
        artifact = api("actions/artifacts/" + str(expected["id"]), deadline)
        size = expected.get("bytes", expected.get("size"))
        digest = expected.get("digest", "sha256:" + expected.get("sha256", ""))
        need(artifact["id"] == expected["id"] and artifact["name"] == expected["name"] and artifact["size_in_bytes"] == size, "ARTIFACT_METADATA")
        need(artifact.get("digest") == digest and artifact["expired"] is False, "ARTIFACT_DIGEST_OR_EXPIRY")
        need(artifact["workflow_run"]["id"] == inp["run"] and artifact["workflow_run"]["head_sha"] == inp["head"]
             and artifact["workflow_run"]["head_branch"] == inp["branch"], "ARTIFACT_RUN")
        bounded(deadline, "METADATA_DEADLINE")
        return {"phaseDeadline": phase_deadline, "apiVerified": True, "artifact": {"id": expected["id"], "name": expected["name"],
                "bytes": size, "sha256": digest.removeprefix("sha256:")},
                "original": {"run": inp["run"], "attempt": inp["attempt"], "job": inp["job"], "head": inp["head"],
                             "conclusion": "failure"}}

def download(target, metadata):
    global CURRENT
    CURRENT = target["id"] + ":download"
    deadline = min(metadata["phaseDeadline"], now() + target["downloadBudgetMs"] / 1000, S["deadline"])
    with absolute_phase(deadline, "DOWNLOAD_ABSOLUTE_DEADLINE"):
        token = os.environ.get("GH_TOKEN", "")
        need(token, "API_CREDENTIAL_MISSING")
        url = "https://api.github.com/repos/" + R["repository"] + "/actions/artifacts/" + str(metadata["artifact"]["id"]) + "/zip"
        location = request(url, {"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
                                "X-GitHub-Api-Version": "2022-11-28", "Accept-Encoding": "identity"}, deadline, 65536, redirect=True)
        need(isinstance(location, str) and len(location) <= 8192 and not any(ord(x) < 32 for x in location), "DOWNLOAD_REDIRECT")
        parts = urllib.parse.urlsplit(location)
        host = parts.hostname or ""
        need(parts.scheme == "https" and parts.username is None and parts.password is None and parts.port in (None, 443)
             and not parts.fragment and (host.endswith(".blob.core.windows.net") or host.endswith(".githubusercontent.com")), "DOWNLOAD_HOST")
        # No credential is forwarded to the temporary download host.
        data = request(location, {"Accept": "application/octet-stream", "Accept-Encoding": "identity"}, deadline,
                       target["download"]["maximumBytes"])
        need(isinstance(data, bytes) and len(data) == metadata["artifact"]["bytes"], "ZIP_EXACT_BYTES")
        need(sha(data) == metadata["artifact"]["sha256"], "ZIP_EXACT_SHA256")
        bounded(deadline, "DOWNLOAD_COMPLETE_DEADLINE")
        return data

def local_record(data, info, limit):
    offset = info.header_offset
    need(offset + 30 <= limit, "ZIP_LOCAL_HEADER_BOUND")
    header = struct.unpack_from("<4s5H3I2H", data, offset)
    signature, version, flags, method, _, _, crc, compressed, expanded, namesize, extrasize = header
    need(signature == b"PK\x03\x04" and flags == info.flag_bits and method == info.compress_type
         and version == info.extract_version, "ZIP_LOCAL_CENTRAL_FIELDS")
    extra_start = offset + 30 + namesize
    body_start = extra_start + extrasize
    need(body_start <= limit, "ZIP_LOCAL_VARIABLE_FIELDS")
    local_name = data[offset + 30:extra_start].decode("utf-8" if flags & 2048 else "cp437", errors="strict")
    need(local_name == info.orig_filename, "ZIP_LOCAL_NAME")
    extras = {}
    cursor = extra_start
    while cursor < body_start:
        need(cursor + 4 <= body_start, "ZIP_EXTRA_HEADER")
        tag, length = struct.unpack_from("<HH", data, cursor)
        cursor += 4
        need(cursor + length <= body_start and tag not in extras, "ZIP_EXTRA_BOUND_OR_DUPLICATE")
        extras[tag] = data[cursor:cursor + length]
        cursor += length
    zip64 = compressed == 0xffffffff or expanded == 0xffffffff
    if zip64:
        need(1 in extras, "ZIP64_LOCAL_EXTRA")
        values = extras[1]
        cursor = 0
        if expanded == 0xffffffff:
            need(cursor + 8 <= len(values), "ZIP64_EXPANDED_SIZE")
            expanded = struct.unpack_from("<Q", values, cursor)[0]
            cursor += 8
        if compressed == 0xffffffff:
            need(cursor + 8 <= len(values), "ZIP64_COMPRESSED_SIZE")
            compressed = struct.unpack_from("<Q", values, cursor)[0]
    descriptor = bool(flags & 8)
    if descriptor:
        need(crc in (0, info.CRC) and compressed in (0, info.compress_size)
             and expanded in (0, info.file_size), "ZIP_LOCAL_DESCRIPTOR_PLACEHOLDERS")
    else:
        need((crc, compressed, expanded) == (info.CRC, info.compress_size, info.file_size), "ZIP_LOCAL_SIZES_CRC")
    end = body_start + info.compress_size
    need(end <= limit, "ZIP_COMPRESSED_OVERLAP")
    if descriptor:
        if data[end:end + 4] == b"PK\x07\x08":
            end += 4
        width = 20 if zip64 else 12
        need(end + width <= limit, "ZIP_DESCRIPTOR_BOUND")
        observed = struct.unpack_from("<IQQ" if zip64 else "<III", data, end)
        need(observed == (info.CRC, info.compress_size, info.file_size), "ZIP_DESCRIPTOR_CENTRAL_FIELDS")
        end += width
    need(end <= limit, "ZIP_MEMBER_OVERLAP")

def zip_index(data, target, deadline):
    archive = zipfile.ZipFile(io.BytesIO(data), "r")
    try:
        infos = archive.infolist()
        policy = target["archive"]
        count_cap = policy.get("maximumMembers", policy.get("maxMembers"))
        size_cap = policy.get("maximumTotalDeclaredExpandedBytes", policy.get("maxExpandedBytes"))
        need(0 < len(infos) <= count_cap, "ZIP_MEMBER_COUNT")
        result = {}
        canonical_names = set()
        offsets = set()
        total = 0
        ordered = sorted(infos, key=lambda item: item.header_offset)
        limits = {item.header_offset: ordered[index + 1].header_offset if index + 1 < len(ordered)
                  else archive.start_dir for index, item in enumerate(ordered)}
        for info in infos:
            bounded(deadline, "ZIP_INDEX_DEADLINE")
            name = info.filename
            need(info.orig_filename == name and 0 < len(name.encode("utf-8")) <= 1024, "ZIP_NAME")
            need(not name.startswith("/") and "\\" not in name and not any(ord(x) < 32 or ord(x) == 127 for x in name), "ZIP_PATH")
            canonical = name[:-1] if info.is_dir() else name
            need(canonical and all(x not in ("", ".", "..") for x in canonical.split("/")), "ZIP_PATH_COMPONENT")
            need(canonical not in canonical_names and info.header_offset not in offsets, "ZIP_DUPLICATE_NORMALIZED")
            need(0 <= info.header_offset <= len(data) - 30, "ZIP_OFFSET")
            need(info.compress_type in (0, 8) and not (info.flag_bits & (1 | 32 | 64 | 8192)), "ZIP_COMPRESSION_OR_ENCRYPTION")
            mode = (info.external_attr >> 16) & 0xffff
            kind = stat.S_IFMT(mode)
            need(kind in (0, stat.S_IFREG, stat.S_IFDIR) and (not info.is_dir() or info.file_size == 0), "ZIP_MEMBER_KIND")
            need(kind != stat.S_IFDIR or info.is_dir(), "ZIP_DIRECTORY_SUFFIX")
            need(kind != stat.S_IFREG or not info.is_dir(), "ZIP_REGULAR_SUFFIX")
            need(info.file_size >= 0 and info.compress_size >= 0, "ZIP_MEMBER_SIZE")
            total += info.file_size
            need(total <= size_cap, "ZIP_EXPANDED_BOUND")
            local_record(data, info, limits[info.header_offset])
            # stdlib independently validates the local filename and compressed overlap.
            with archive.open(info, "r"):
                pass
            offsets.add(info.header_offset)
            canonical_names.add(canonical)
            result[name] = info
        return archive, result, total
    except BaseException:
        archive.close()
        raise

def read_member(archive, info, maximum, deadline):
    need(info.file_size <= maximum and not info.is_dir(), "MEMBER_READ_BOUND")
    bounded(deadline, "MEMBER_READ_DEADLINE")
    with archive.open(info, "r") as stream:
        data = stream.read(info.file_size + 1)
        need(len(data) == info.file_size and stream.read(1) == b"", "MEMBER_EXACT_SIZE")
    bounded(deadline, "MEMBER_CRC_COMPLETE_DEADLINE")
    # ZipExtFile validates CRC32 at EOF. Raw operational members are never SHA/Git hashed.
    return data


# Every projector below constructs a new object from closed primitives. No source
# member, recursive result, message, argv, environment or stream digest is copied.
def object_value(value):
    need(type(value) is dict, "SCHEMA_OBJECT")
    return value

def integer(value, maximum=10**15, minimum=0):
    need(type(value) is int and minimum <= value <= maximum, "SCHEMA_INTEGER")
    return value

def number(value):
    need(type(value) in (int, float) and math.isfinite(value) and 0 <= value <= 10**15, "SCHEMA_NUMBER")
    return value

def boolean(value):
    need(type(value) is bool, "SCHEMA_BOOLEAN")
    return value

def choice(values):
    def accept(value):
        need(type(value) is str and value in values, "SCHEMA_ENUM")
        return value
    return accept

def exact(expected):
    def accept(value):
        need(type(value) is type(expected) and value == expected, "SCHEMA_IDENTITY")
        return value
    return accept

def nullable(accept):
    return lambda value: None if value is None else accept(value)

def iso_time(value):
    need(type(value) is str and re.fullmatch(r"\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z", value), "SCHEMA_TIME")
    return value

def sequence(value, maximum):
    need(type(value) is list and len(value) <= maximum, "SCHEMA_ARRAY")
    return value

def fields(value, validators, required=()):
    value = object_value(value)
    need(all(key in value for key in required), "SCHEMA_REQUIRED")
    return {key: accept(value[key]) for key, accept in validators.items() if key in value}

def rules(name):
    return C["targets"][1]["projections"][name]

def operation():
    return C["targets"][1]["input"]

def public_message(value):
    if value is None:
        return {"messagePresent": False}
    need(type(value) is str and len(value.encode("utf-8")) <= 2097152, "MESSAGE_SHAPE")
    policy = C["messageClassification"]
    lines = value.splitlines()
    first = lines[0] if lines else ""
    for kind in policy["exceptionClasses"]:
        prefix = kind + ": "
        if first.startswith(prefix):
            first = first[len(prefix):]
            break
    suffixes = set(rules("b9-cases")["caseNames"] + rules("b10-cases")["caseNames"] +
                   rules("b10-commands")["names"] + rules("b10-physical-phases")["names"])
    matches = []
    for group in policy["sourceMessageCatalog"]:
        for code, line, literal in group["rows"]:
            matched = first == literal
            if not matched and literal.endswith(": ") and first.startswith(literal):
                matched = first[len(literal):] in suffixes
            if matched:
                matches.append({"code": code, "file": group["sourceFile"], "line": line})
    result = {"messagePresent": True, "rawMessageOmitted": True,
              "classification": "SOURCE_LITERAL_MATCH" if len(matches) == 1 else
              "MULTIPLE_SOURCE_LITERAL_MATCHES" if matches else "UNCLASSIFIED_MESSAGE_OMITTED",
              "matches": matches}
    frames = []
    for line in lines[1:]:
        for source in policy["publicSourceFrames"]:
            pattern = r"(?:^|[/\\(\s])" + re.escape(source["file"]) + r":([0-9]+):([0-9]+)(?:\)|\s|$)"
            found = re.search(pattern, line)
            if found:
                lineno, column = int(found.group(1)), int(found.group(2))
                if 1 <= lineno <= source["lineCount"] and 1 <= column <= policy["maximumColumn"]:
                    frame = {"file": source["file"], "line": lineno, "column": column}
                    if frame not in frames:
                        frames.append(frame)
        if len(frames) >= policy["maxFrames"]:
            break
    result["sourceFrames"] = frames[:policy["maxFrames"]]
    return result

def with_message(result, value, key="message"):
    if key in value:
        result["messageClassification"] = public_message(value[key])
    return result

def failure(value, kind):
    policy = rules(kind)
    validators = {"phase" if kind == "b9-failure" else "stage":
                  choice(policy["phases" if kind == "b9-failure" else "stages"])}
    validators["time" if kind == "b9-failure" else "at"] = iso_time
    required = ("phase",) if kind == "b9-failure" else ("stage",)
    return with_message(fields(value, validators, required), value)

def caller_stage(value, kind):
    policy = rules("caller-stage")
    result = fields(value, {"status": choice(policy["statuses"]), "stage": choice(policy["stages"]),
                    "durationMs": number, "source": exact(R["product"]),
                    "qualification": exact(operation()["head"])}, ("status", "stage"))
    if kind == "caller-failure":
        need(result["status"] == "FAIL", "CALLER_FAILURE_STATUS")
    if kind == "caller-restoration":
        for key in ("independentNodeProcess", "ownedWorkRemoved", "removedOnlyJournalOwnedDirectory",
                    "mayProceedToB10", "b9IntegralVerdictUnchanged", "noJournalIsNotAccepted"):
            if key in value:
                result[key] = boolean(value[key])
        for key in ("restoration", "originalCheckout"):
            if key in value:
                result[key] = fields(value[key], {"status": choice(
                    ["RESTORED", "RESTORED_AND_VERIFIED", "RESTORATION_FAILED", "UNCHANGED"])}, ("status",))
    return with_message(result, value)

def caller_summary(value):
    policy = rules("caller-summary")
    result = fields(value, {"status": choice(policy["statuses"]), "source": exact(R["product"]),
                    "tree": exact(R["productTree"]), "base": exact(R["base"]),
                    "qualification": exact(operation()["head"]), "run": exact(str(operation()["run"])),
                    "attempt": exact(operation()["attempt"]),
                    "publishedCheckStatus": choice(["NOT_RUN", "FAIL", "PUBLISHED_CHECKS_PASS"]),
                    "canonicalReaderStatus": choice(["NOT_RUN"] + rules("canonical-reader")["statuses"]),
                    "integralB11": choice(["NOT_QUALIFIED",
                        "PENDING_ROOT_ADMISSION_OF_PRIOR_STAGES_READERS_AND_PUBLIC_RECEIPTS"]),
                    "globalQualificationDeclared": exact(False), "fullColdGateRun": exact(False),
                    "installedFormatsGateRun": exact(False),
                    "failedFullGuardCannotBeConvertedByScopedEvidenceOrRestoration": exact(True),
                    "privateLogsValuesOrDigestsReemitted": exact(False)},
                    ("status", "source", "tree", "qualification", "requirements"))
    result["requirements"] = fields(value["requirements"], {key: boolean for key in policy["requirements"]},
                                    policy["requirements"])
    return result

def private_cache(value):
    return fields(value, {"created": boolean, "removed": boolean}, ("created", "removed"))

def canonical_failure(value):
    policy = rules("canonical-reader")
    result = fields(value, {"request": choice(policy["requests"]), "stage": choice(policy["stages"]),
                    "kind": choice(policy["kinds"]), "privateValuesAndDigestsRetained": exact(False)},
                    ("request", "stage", "kind", "privateValuesAndDigestsRetained", "privateCache"))
    result["privateCache"] = private_cache(value["privateCache"])
    return result

def canonical_reader(value):
    policy = rules("canonical-reader")
    validators = {"format": exact(1), "status": choice(policy["statuses"])}
    validators.update({key: exact(False) for key in policy["flagsFalse"]})
    result = fields(value, validators, ("format", "status", "failures", "observations", "firstFailure"))
    result["failures"] = [canonical_failure(row) for row in sequence(value["failures"], 2)]
    result["firstFailure"] = None if value["firstFailure"] is None else canonical_failure(value["firstFailure"])
    result["observations"] = []
    for row in sequence(value["observations"], 2):
        out = fields(row, {"request": choice(policy["requests"]),
                     "status": choice(["CANONICAL_CONTROLS_PASS", "FAILED_TEST_RUN_RETAINED_WITH_CANONICAL_CONTROLS"]),
                     "successfulTests": boolean, "testConclusion": choice(["success", "failure"]),
                     "declaredCaseCount": lambda x: integer(x, 10)}, ("request", "status", "controls", "logs"))
        out["controls"] = fields(row["controls"], {"required": boolean, "verdict": choice(policy["verdicts"])},
                                 ("required",))
        out["privateCache"] = private_cache(object_value(row["logs"])["privateCache"])
        result["observations"].append(out)
    result["failureCount"] = len(result["failures"])
    result["observationCount"] = len(result["observations"])
    return result

def b9_case(value):
    policy = rules("b9-cases")
    result = fields(value, {"name": choice(policy["caseNames"]), "status": choice(["PASS", "FAIL"]),
                    "durationMs": number}, ("name", "status"))
    return with_message(result, value, "error")

def b9_restoration(value):
    policy = rules("b9-restoration")
    result = fields(value, {"status": choice(policy["statuses"]), "originalCheckoutWritten": exact(False)},
                    ("status", "result", "failure"))
    result["result"] = [fields(row, {"label": choice(policy["labels"]), "restored": boolean,
                         "filesVerified": integer, "originalCheckout": boolean, "written": boolean},
                         ("label", "restored")) for row in sequence(value["result"], 5)]
    result["failure"] = [with_message(fields(row, {"label": choice(policy["labels"])}, ("label",)), row, "error")
                         for row in sequence(value["failure"], 5)]
    return result

def b9_summary(value):
    result = fields(value, {"format": exact(1), "status": choice(["RUNNING", "FAIL", "PASS"]),
                    "source": exact(R["product"]), "tree": exact(R["productTree"]),
                    "freeze": exact(R["toolkitFreeze"]), "base": exact(R["base"]), "durationMs": number,
                    "originalCheckoutWritten": exact(False), "referenceOrOriginalIndexMutation": exact(False),
                    "readersRequireSemanticClassification": exact(True)},
                    ("format", "status", "source", "tree", "freeze", "base", "cases"))
    result["cases"] = [b9_case(row) for row in sequence(value["cases"], 24)]
    if "firstFailure" in value:
        result["firstFailure"] = None if value["firstFailure"] is None else failure(value["firstFailure"], "b9-failure")
    if "scopedEvidence" in value:
        result["scopedEvidence"] = fields(value["scopedEvidence"], {
            "status": choice(["COLLECTED_AND_RESTORED", "INCOMPLETE_OR_FAILED"]),
            "requiredCount": exact(22), "observedCount": lambda x: integer(x, 22),
            "restorationStatus": choice(["RESTORED_AND_VERIFIED", "RESTORATION_FAILED", "NOT_RESTORED"])},
            ("status", "requiredCount", "observedCount"))
    if "fullGate" in value:
        result["fullGate"] = fields(value["fullGate"], {"status": choice(["PASS", "FAIL", "NOT_RUN"]),
            "requiredForIntegralB9": exact(True), "approvalsInjectedByHelper": exact(False)}, ("status",))
    if "restoration" in value:
        result["restoration"] = None if value["restoration"] is None else fields(value["restoration"],
            {"status": choice(rules("b9-restoration")["statuses"])}, ("status",))
    return result

def b9_command(value):
    result = fields(value, {"sequence": integer, "durationMs": number,
                    "exitCode": nullable(lambda x: integer(x, 255, -255)),
                    "signal": nullable(choice(["SIGKILL", "SIGTERM", "SIGABRT", "SIGSEGV", "SIGINT", "SIGPIPE"])),
                    "stdoutBytes": integer, "stderrBytes": integer}, ("sequence", "durationMs", "exitCode", "signal"))
    executable = object_value(value).get("executable")
    need(type(executable) is str, "EXECUTABLE_CLASS")
    name = PurePosixPath(executable).name
    result["executableClass"] = name if name in ("git", "bun", "node", "timeout") else "other"
    return result

def b9_gates(value):
    value = object_value(value)
    out = {"boundaryPresent": "boundary" in value and value["boundary"] is not None}
    for key in ("boundary", "guard"):
        if key in value and value[key] is not None:
            item = object_value(value[key])
            out[key] = fields(item, {"code": lambda x: integer(x, 255, -255)})
    return out

def b10_case(value):
    result = fields(value, {"id": choice(rules("b10-cases")["caseNames"]),
                    "status": choice(["OBSERVED_PENDING_RESTORE", "PASS", "FAIL"])}, ("id", "status"))
    if "stale" in value:
        result["stale"] = fields(value["stale"], {"status": lambda x: integer(x, 255, -255),
                                                "rejectedAsStale": boolean})
    return result

def b10_restoration(value):
    return fields(value, {"status": exact("RESTORED"), "binding": exact(R["product"]), "trackedFiles": integer,
        "head": exact(operation()["head"]), "tree": exact(R["operationalTree"]),
        "originalIndexBytesAndMode": exact(True), "referencesUnchanged": exact(True),
        "statusRestored": exact(True), "newSkillAbsent": exact(True)}, ("status", "binding", "head", "tree"))

def b10_summary(value):
    result = fields(value, {"format": exact(1), "status": choice(["FAIL", "PASS", "INCOMPLETE"]),
                    "sourceCommit": exact(R["product"]), "sourceTree": exact(R["productTree"]),
                    "freeze": exact(R["toolkitFreeze"]), "actualHead": nullable(exact(operation()["head"])),
                    "commandCount": lambda x: integer(x, 512), "seconds": number,
                    "inheritedEnvironmentUnchanged": boolean, "noTestsExecutedUnderMutation": exact(True),
                    "sourceRestorationVerified": nullable(boolean),
                    "referencesAndOriginalIndexVerified": nullable(boolean)},
                    ("format", "status", "sourceCommit", "sourceTree", "freeze", "cases"))
    result["cases"] = [b10_case(row) for row in sequence(value["cases"], 4)]
    if "firstFailure" in value:
        result["firstFailure"] = None if value["firstFailure"] is None else failure(value["firstFailure"], "b10-failure")
    if "finalRestoration" in value:
        result["finalRestoration"] = None if value["finalRestoration"] is None else b10_restoration(value["finalRestoration"])
    return result

def b10_command(value):
    return fields(value, {"name": choice(rules("b10-commands")["names"]), "deadlineSeconds": exact(90),
        "exitCode": nullable(lambda x: integer(x, 255, -255)),
        "signal": nullable(choice(["SIGKILL", "SIGTERM", "SIGABRT", "SIGSEGV", "SIGINT", "SIGPIPE"])),
        "stdoutBytes": integer, "stderrBytes": integer, "inheritedEnvironmentUnchanged": exact(True)},
        ("name", "deadlineSeconds", "exitCode", "signal", "stdoutBytes", "stderrBytes"))

def b10_phase(value):
    result = fields(value, {"name": choice(rules("b10-physical-phases")["names"]),
        "trackedFiles": integer, "preservedGitMetadataAndIndex": boolean},
        ("name", "trackedFiles", "preservedGitMetadataAndIndex", "changedTracked"))
    changes = sequence(value["changedTracked"], len(R["allowedMutationPaths"]))
    need(all(type(item) is str and item in R["allowedMutationPaths"] for item in changes), "PHYSICAL_PATH_NOT_ALLOWLISTED")
    need(len(set(changes)) == len(changes), "PHYSICAL_DUPLICATE_PATH")
    result["changedTracked"] = changes
    result["changedTrackedCount"] = len(changes)
    return result

def project(kind, value):
    if kind in ("caller-stage", "caller-failure", "caller-restoration"):
        return caller_stage(value, kind)
    if kind in ("b9-failure", "b10-failure"):
        return failure(value, kind)
    singles = {"caller-summary": caller_summary, "canonical-reader": canonical_reader,
               "b9-summary": b9_summary, "b9-gates": b9_gates, "b9-restoration": b9_restoration,
               "b10-summary": b10_summary, "b10-restoration": b10_restoration}
    if kind in singles:
        return singles[kind](value)
    arrays = {"b9-cases": (b9_case, 24), "b9-commands": (b9_command, 2048),
              "b10-cases": (b10_case, 4), "b10-commands": (b10_command, 512),
              "b10-physical-phases": (b10_phase, 13)}
    need(kind in arrays, "PROJECTOR_NOT_FROZEN")
    projector, maximum = arrays[kind]
    return [projector(row) for row in sequence(value, maximum)]

def preflight_projection(data, target):
    value = strict(data)
    policy = target["receiptValidation"]
    need(type(value) is dict and value.get("schemaVersion") == 1 and value.get("status") == "FAILED"
         and value.get("kind") == "predecessor-artifact-data-inspection", "PREFLIGHT_RECEIPT_SCHEMA")
    identity = object_value(value["identity"])
    need({key: identity.get(key) for key in policy["identity"]} == policy["identity"], "PREFLIGHT_RECEIPT_IDENTITY")
    need(value.get("configSha256") == policy["configSha256"] and value.get("helperBinding") == policy["helperBinding"],
         "PREFLIGHT_HELPER_BINDING")
    need(value.get("failure") == policy["expectedFailure"], "PREFLIGHT_FIRST_FAILURE")
    need(value.get("cleanupComplete") is True, "PREFLIGHT_ORIGINAL_CLEANUP")
    for key in ("trackedBefore", "trackedAfter"):
        tracked_value = object_value(value[key])
        need(tracked_value.get("head") == identity["q"] and tracked_value.get("trackedEntries") == policy["trackedEntries"]
             and tracked_value.get("treeListingSha256") == policy["trackedTreeListingSha256"]
             and tracked_value.get("unchanged") is True, "PREFLIGHT_TRACKED_IDENTITY")
    commands = sequence(value["commands"], 2048)
    selected = [row for row in commands if object_value(row).get("number") == policy["command"]]
    need(len(selected) == 1, "PREFLIGHT_COMMAND_COUNT")
    command = selected[0]
    for key, expected in (("expectedExitCode", policy["expectedExitCode"]), ("exitCode", policy["observedExitCode"]),
                          ("stdoutBytes", policy["stdoutBytes"]), ("stderrBytes", policy["stderrBytes"]),
                          ("stderrDiagnosticTruncated", policy["stderrDiagnosticTruncated"]),
                          ("phase", policy["expectedFailure"]["phase"]), ("executable", "/usr/bin/python3"),
                          ("signal", None), ("exited", True)):
        need(type(command.get(key)) is type(expected) and command[key] == expected, "PREFLIGHT_COMMAND_BINDING")
    argv = sequence(command["argv"], 8)
    need(all(type(item) is str for item in argv) and len(argv) == 4 and argv[:2] == ["-I", "-B"]
         and PurePosixPath(argv[2]).name == "archive-data.py" and PurePosixPath(argv[3]).name == policy["expectedSpec"], "PREFLIGHT_COMMAND_ROLE")
    stderr = command.get("stderrData")
    need(type(stderr) is str and len(stderr.encode("utf-8")) == policy["stderrBytes"], "PREFLIGHT_STDERR_SIZE")
    diagnostic = strict(stderr.encode("utf-8"))
    pub = target["publicProjection"]
    need(type(diagnostic) is dict and set(diagnostic) == set(pub["stderrSchema"]["exactKeys"]), "PREFLIGHT_DIAGNOSTIC_KEYS")
    need(diagnostic["schemaVersion"] == 1 and diagnostic["status"] == "FAILED", "PREFLIGHT_DIAGNOSTIC_SCHEMA")
    code = choice(pub["literalInspectionErrorCodes"] + pub["standardExceptionCodes"])(diagnostic["error"])
    cleanup = [choice(["ARCHIVE_CLOSE", "ARCHIVE_OUTPUT_CLOSE"])(item)
               for item in sequence(diagnostic["cleanupFailures"], 16)]
    result = {"scope": "EXACT_EXISTING_RECEIPT_ERROR_CODE_ONLY", "status": "CLOSED_DIAGNOSTIC_READ",
              "originalStatus": "FAILED", "phase": policy["expectedFailure"]["phase"],
              "command": policy["command"], "expectedExitCode": policy["expectedExitCode"],
              "observedExitCode": policy["observedExitCode"], "pythonErrorCode": code,
              "pythonCleanupCodes": cleanup, "sourceRole": policy["roleFromPinnedSourceOrder"],
              "sourceReceiptIdentityVerified": True, "helperBindingsVerified": True,
              "originalTrackedConcordanceVerified": True, "originalCleanupComplete": True,
              "rawStderrOrArgumentsExported": False, "originalFailureChanged": False}
    need(len(encoded(result)) <= pub["maximumPublicReceiptBytes"], "PREFLIGHT_PUBLIC_BOUND")
    return result


def public_file(name, value):
    need(name in ("preflight.json", "operational.json"), "PUBLIC_FILE_NAME")
    data = encoded(value)
    prior = sum(item["bytes"] for item in S.get("publicFiles", []) if item["path"] != name)
    need(prior + len(data) <= C["combinedBudgets"]["maximumPublicOutputBytes"] - 32768, "PUBLIC_OUTPUT_BOUND")
    need(not (PUBLIC / name).exists(), "PUBLIC_FILE_ALREADY_EXISTS")
    write_owned(PUBLIC / name, value, exclusive=True)
    S.setdefault("publicFiles", []).append({"path": name, "bytes": len(data), "sha256": sha(data), "blob": blob(data)})
    write_owned(STATE, S)

def metadata_public(metadata):
    return {"apiVerified": metadata["apiVerified"], "artifact": metadata["artifact"], "original": metadata["original"]}

def read_preflight(target, metadata):
    global CURRENT
    data = None
    archive = None
    try:
        data = download(target, metadata)
        CURRENT = "preflight:zip-and-json"
        deadline = min(metadata["phaseDeadline"], now() + target["zipAndJsonBudgetMs"] / 1000, S["deadline"])
        with absolute_phase(deadline, "PREFLIGHT_ZIP_JSON_ABSOLUTE_DEADLINE"):
            archive, members, expanded = zip_index(data, target, deadline)
            expected = target["input"]["receipt"]
            need(expected["path"] in members, "PREFLIGHT_RECEIPT_MISSING")
            info = members[expected["path"]]
            need(info.file_size == expected["bytes"], "PREFLIGHT_RECEIPT_DECLARED_SIZE")
            receipt = read_member(archive, info, expected["bytes"], deadline)
            # These two receipt hashes were already public before this diagnostic.
            need(sha(receipt) == expected["sha256"] and blob(receipt) == expected["blob"], "PREFLIGHT_KNOWN_RECEIPT_IDENTITY")
            projection = preflight_projection(receipt, target)
            result = {"format": 1, "target": "preflight", "status": "EXACT_CLOSED_DIAGNOSTIC_READ",
                      **metadata_public(metadata), "member": expected,
                      "zip": {"entryCount": len(members), "declaredExpandedBytes": expanded,
                              "allCentralAndLocalHeadersValidated": True, "selectedMemberCrcValidated": True},
                      "projection": projection, "originalConclusionChanged": False}
            receipt = None
            archive.close()
            archive = None
            data = None
            bounded(deadline, "PREFLIGHT_PROJECTION_AND_CLEANUP_DEADLINE")
            return result
    finally:
        if archive is not None:
            archive.close()
        data = None

def read_operational(target, metadata):
    global CURRENT
    data = None
    archive = None
    try:
        data = download(target, metadata)
        CURRENT = "operational:zip-and-json"
        deadline = min(metadata["phaseDeadline"], now() + target["zipAndJsonBudgetMs"] / 1000, S["deadline"])
        with absolute_phase(deadline, "OPERATIONAL_ZIP_JSON_ABSOLUTE_DEADLINE"):
            archive, members, expanded = zip_index(data, target, deadline)
            paths = set(target["inventory"]["publicPaths"])
            inventory = [{"path": name, "declaredExpandedBytes": info.file_size,
                          "compressedBytes": info.compress_size, "compressionMethod": info.compress_type}
                         for name, info in sorted(members.items()) if name in paths]
            slots = []
            materialized = 0
            schema_rejections = 0
            for slot in target["archive"]["fixedMemberSlots"]:
                CURRENT = "operational:slot-" + str(slot["slot"])
                bounded(deadline, "OPERATIONAL_SLOT_DEADLINE")
                row = {"slot": slot["slot"], "path": slot["path"]}
                info = members.get(slot["path"])
                if info is None:
                    row["status"] = "MISSING_FROM_PARTIAL_ARTIFACT"
                    slots.append(row)
                    continue
                row["member"] = {"declaredExpandedBytes": info.file_size, "compressedBytes": info.compress_size,
                                 "compressionMethod": info.compress_type}
                cap = min(slot["maximumExpandedBytes"], target["archive"]["maximumSelectedMemberBytes"])
                if info.file_size > cap or materialized + info.file_size > target["archive"]["maximumMaterializedSelectedBytes"]:
                    row["status"] = "TOO_LARGE_FOR_DIAGNOSTIC"
                    row["selectedMemberRead"] = False
                    slots.append(row)
                    continue
                member = read_member(archive, info, cap, deadline)
                materialized += len(member)
                need(materialized + C["targets"][0]["input"]["receipt"]["bytes"]
                     <= C["combinedBudgets"]["maximumTotalSelectedMaterializedBytes"], "COMBINED_SELECTED_BOUND")
                row["observedBytes"] = len(member)
                row["selectedMemberCrcValidated"] = True
                try:
                    if slot["path"].endswith(".ndjson"):
                        lines = member.splitlines()
                        need(all(line for line in lines), "NDJSON_EMPTY_RECORD")
                        value = [strict(line) for line in lines]
                    else:
                        value = strict(member)
                    projection = project(slot["projection"], value)
                    projected_bytes = encoded(projection)
                    row.update({"status": "PRESENT_PROJECTED", "projection": projection,
                                "projectionIdentity": {"bytes": len(projected_bytes), "sha256": sha(projected_bytes),
                                                       "blob": blob(projected_bytes)}})
                    value = None
                except BaseException as error:
                    if isinstance(error, Rejected) and "DEADLINE" in error.code:
                        raise
                    row["status"] = "SCHEMA_REJECTED"
                    row["rejection"] = safe_error(error)
                    schema_rejections += 1
                finally:
                    # No raw operational member or excluded free field is SHA/Git hashed.
                    member = None
                slots.append(row)
                bounded(deadline, "OPERATIONAL_PROJECTOR_DEADLINE")
            for item in inventory:
                selected = next((row for row in slots if row["path"] == item["path"]), None)
                if selected is not None:
                    item["diagnosticSlot"] = selected["slot"]
                    item["diagnosticStatus"] = selected["status"]
            result = {"format": 1, "target": "operational",
                      "status": "DECLARED_SUBSET_READ_WITH_SCHEMA_REJECTIONS" if schema_rejections else "DECLARED_SUBSET_READ",
                      **metadata_public(metadata),
                      "partialArtifact": True, "completeOriginalEvidenceClaimed": False,
                      "zip": {"entryCount": len(members), "knownPublicEntryCount": len(inventory),
                              "unlistedEntryCount": len(members) - len(inventory), "declaredExpandedBytes": expanded,
                              "allCentralAndLocalHeadersValidated": True, "unreadMemberCrcClaimed": False},
                      "knownPublicInventory": inventory, "slots": slots, "materializedSelectedBytes": materialized,
                      "schemaRejections": schema_rejections, "newRawMemberHashesCalculated": False,
                      "newRawMemberHashesPublished": False, "originalConclusionChanged": False,
                      "missingSlotsDoNotEstablishNotRun": True, "integralB11": "NOT_QUALIFIED"}
            archive.close()
            archive = None
            data = None
            bounded(deadline, "OPERATIONAL_PROJECTION_AND_CLEANUP_DEADLINE")
            return result
    finally:
        if archive is not None:
            archive.close()
        data = None

def alarm(_signum, _frame):
    raise Rejected("CONTROLLER_ABSOLUTE_DEADLINE")

def run():
    global S, CURRENT, META_DEADLINE, ACTIVE_DEADLINE
    owner, _ = own()
    need(not STATE.exists(), "FRESH_CONTROLLER_STATE")
    began = owner["started"]
    ACTIVE_DEADLINE = owner["deadline"] - 30
    S = {"format": 1, "identity": env_ids(), "started": began, "deadline": owner["deadline"],
         "firstFailure": None, "failures": [], "publicFiles": [], "before": None, "afterMain": None,
         "mainCompleted": False}
    write_owned(STATE, S, exclusive=True)
    signal.signal(signal.SIGALRM, alarm)
    signal.setitimer(signal.ITIMER_REAL, max(0.000001, ACTIVE_DEADLINE - now()))
    try:
        CURRENT = "current:source-admission"
        S["before"] = bind()
        write_owned(STATE, S)
        CURRENT = "current:api-admission"
        META_DEADLINE = min(now() + C["combinedBudgets"]["metadataCombinedMs"] / 1000, S["deadline"])
        with absolute_phase(META_DEADLINE, "CURRENT_API_ABSOLUTE_DEADLINE"):
            S["current"] = current_api()
        metadata = {}
        # Both historical metadata admissions precede either artifact download.
        for target in C["targets"]:
            try:
                metadata[target["id"]] = artifact_metadata(target)
            except BaseException as error:
                record = remember(error)
                public_file(target["id"] + ".json", {"format": 1, "target": target["id"], "status": "INPUT_NOT_ADMITTED",
                    "historicalRun": target["input"]["run"], "historicalJob": target["input"]["job"],
                    "historicalAttempt": target["input"]["attempt"], "historicalHead": target["input"]["head"],
                    "failure": record, "originalConclusionChanged": False})
        bounded(META_DEADLINE, "COMBINED_METADATA_DEADLINE")
        for target in C["targets"]:
            if target["id"] not in metadata:
                continue
            try:
                result = read_preflight(target, metadata[target["id"]]) if target["id"] == "preflight" \
                         else read_operational(target, metadata[target["id"]])
                public_file(target["id"] + ".json", result)
                if result.get("schemaRejections", 0):
                    raise Rejected("OPERATIONAL_SLOT_SCHEMA_REJECTED")
            except BaseException as error:
                record = remember(error)
                if not (PUBLIC / (target["id"] + ".json")).exists():
                    public_file(target["id"] + ".json", {"format": 1, "target": target["id"],
                        "status": "DIAGNOSTIC_READ_REJECTED", **metadata_public(metadata[target["id"]]),
                        "failure": record, "originalConclusionChanged": False})
        S["mainCompleted"] = True
    except BaseException as error:
        remember(error)
    finally:
        CURRENT = "current:main-source-verification"
        try:
            with absolute_phase(ACTIVE_DEADLINE, "MAIN_VERIFICATION_ABSOLUTE_DEADLINE"):
                after = tracked()
                need(S["before"] is not None and after == S["before"], "MAIN_SOURCE_CHANGED")
                S["afterMain"] = after
        except BaseException as error:
            remember(error)
        signal.setitimer(signal.ITIMER_REAL, 0)
        CURRENT = "current:main-deadline"
        try:
            bounded(ACTIVE_DEADLINE, "MAIN_DEADLINE_AFTER_SOURCE_VERIFICATION")
        except BaseException as error:
            remember(error)
        S["mainElapsedSeconds"] = now() - S["started"]
        write_owned(STATE, S)
    # Only the fresh independent finalizer may issue a completed diagnostic receipt.
    print(PROTOCOL + " " + json.dumps({"kind": "main", "status": "FINALIZER_REQUIRED",
          "failed": S["firstFailure"] is not None}, separators=(",", ":")), flush=True)
    return 1 if S["firstFailure"] else 0

def validate_population(plan, valid_state=True):
    required = {"owner.json", "plan.json", "diagnose.py", "runtime.json", "parts", "public"}
    population = {item.name for item in HERE.iterdir()}
    need(required <= population <= required | {"control-state.json"}, "OWNED_POPULATION")
    if "control-state.json" in population:
        need(regular(STATE).st_size <= 65536, "STATE_FILE_BOUND")
    parts = HERE / "parts"
    need(parts.is_dir() and not parts.is_symlink() and stat.S_IMODE(parts.stat().st_mode) == 0o700, "PART_DIRECTORY")
    need({item.name for item in parts.iterdir()} == {row["name"] for row in plan["parts"]}, "PART_POPULATION")
    for row in plan["parts"]:
        file = parts / row["name"]
        regular(file)
        data = file.read_bytes()
        need(len(data) == row["bytes"] and sha(data) == row["sha256"], "CLEANUP_PART_IDENTITY")
    observed_public = {item.name for item in PUBLIC.iterdir()}
    need(observed_public <= {"preflight.json", "operational.json"}, "PUBLIC_POPULATION_ALLOWLIST")
    for name in observed_public:
        need(regular(PUBLIC / name).st_size <= 262144, "PUBLIC_FILE_BOUND")
    if valid_state:
        expected_public = {row["path"] for row in S["publicFiles"]}
        need(expected_public == observed_public, "PUBLIC_POPULATION")
        for row in S["publicFiles"]:
            data = (PUBLIC / row["path"]).read_bytes()
            need(len(data) == row["bytes"] and sha(data) == row["sha256"] and blob(data) == row["blob"], "PUBLIC_PROJECTION_CHANGED")
            strict(data)

def remove_owned(plan, discard_public=False):
    # No recursion: every path is in the verified namespace and closed population.
    # State loss makes collected public projections unadmissible; remove those
    # known owned output files without reading or hashing their contents.
    if discard_public:
        for file in PUBLIC.iterdir():
            file.unlink()
    for row in plan["parts"]:
        (HERE / "parts" / row["name"]).unlink()
    (HERE / "parts").rmdir()
    for name in ("control-state.json", "runtime.json", "diagnose.py", "plan.json", "owner.json"):
        file = HERE / name
        if file.exists():
            file.unlink()
    need({item.name for item in HERE.iterdir()} == {"public"}, "OWNED_HELPERS_REMAIN")
    return True

def transport():
    names = ("preflight.json", "operational.json", "finalization.json")
    files = []
    contents = {}
    total = 0
    for name in names:
        file = PUBLIC / name
        if not file.exists():
            continue
        regular(file)
        data = file.read_bytes()
        strict(data)
        total += len(data)
        need(total <= C["combinedBudgets"]["maximumPublicOutputBytes"], "FINAL_PUBLIC_BOUND")
        files.append({"path": name, "bytes": len(data), "sha256": sha(data), "blob": blob(data),
                      "chunks": math.ceil(len(data) / 6144)})
        contents[name] = data
    manifest = {"format": 1, "protocol": PROTOCOL, "scope": "CLOSED_EXISTING_ARTIFACT_DIAGNOSTIC_ONLY",
                "identity": S["identity"], "authority": R["freeze"], "historicalProduct": R["product"],
                "files": files, "publicBytes": total, "originalPreflight": "FAILED",
                "originalOperational": "FAILURE", "integralB11": "NOT_QUALIFIED", "full90B": "NOT_RUN_NOT_RATIFIED",
                "noRawMembersLogsPrivateValuesOrDigests": True, "completedFooterAndApiConclusionRequired": True}
    manifest_data = encoded(manifest)
    need(total + len(manifest_data) <= C["combinedBudgets"]["maximumPublicOutputBytes"], "PUBLIC_MANIFEST_BOUND")
    frames = [{"kind": "manifest", "manifest": manifest}]
    count = 0
    for item in files:
        data = contents[item["path"]]
        for index, offset in enumerate(range(0, len(data), 6144)):
            frames.append({"kind": "chunk", "path": item["path"], "index": index,
                           "data": base64.b64encode(data[offset:offset + 6144]).decode("ascii")})
            count += 1
        frames.append({"kind": "file-complete", **item})
    frames.append({"kind": "complete", "files": len(files), "chunks": count, "publicBytes": total,
                   "manifestSha256": sha(manifest_data), "manifestBlob": blob(manifest_data),
                   "diagnosticOnly": True, "requiresActualApiConclusion": True})
    lines = [PROTOCOL.encode("ascii") + b" " + encoded(frame) for frame in frames]
    need(all(len(line) < 12000 for line in lines), "PUBLIC_FRAME_LINE_BOUND")
    wire = b"".join(lines)
    need(len(wire) <= C["combinedBudgets"]["maximumWireBytes"], "PUBLIC_WIRE_BOUND")
    write_owned(PUBLIC / "transport-manifest.json", manifest)
    return wire

def finalize():
    global S, CURRENT, ACTIVE_DEADLINE
    # A short bootstrap alarm also bounds ownership reads before the durable
    # shared clock can be loaded. This is never a replacement success deadline.
    signal.signal(signal.SIGALRM, alarm)
    signal.setitimer(signal.ITIMER_REAL, 5)
    owner, plan = own()
    signal.setitimer(signal.ITIMER_REAL, 0)
    ACTIVE_DEADLINE = owner["deadline"]
    valid_state = False
    state_failure = None
    CURRENT = "finalizer:state"
    try:
        with absolute_phase(min(now() + 2, owner["deadline"] - 10), "FINALIZER_STATE_DEADLINE"):
            candidate = strict(read_owned("control-state.json", 65536))
            need(candidate["format"] == 1 and candidate["identity"] == env_ids()
                 and candidate["started"] == owner["started"] and candidate["deadline"] == owner["deadline"]
                 and type(candidate["failures"]) is list and len(candidate["failures"]) <= 32
                 and type(candidate["publicFiles"]) is list and len(candidate["publicFiles"]) <= 2, "FINALIZER_STATE")
            S = candidate
            valid_state = True
    except BaseException as error:
        state_failure = safe_error(error)
        S = {"format": 1, "identity": env_ids(), "started": owner["started"], "deadline": owner["deadline"],
             "firstFailure": state_failure, "failures": [state_failure], "before": None,
             "publicFiles": [], "mainCompleted": False}
    def retain(error):
        item = safe_error(error)
        S["firstFailure"] = S.get("firstFailure") or item
        S.setdefault("failures", []).append(item)
    source = None
    cleanup = False
    verified = False
    discard_public = not valid_state
    CURRENT = "finalizer:source-and-payload-admission"
    try:
        with absolute_phase(owner["deadline"] - 10, "FINAL_SOURCE_VERIFICATION_DEADLINE"):
            source = bind()
            need(S["before"] is not None and source == S["before"], "FINALIZER_SOURCE_CHANGED")
            verified = True
    except BaseException as error:
        retain(error)
    CURRENT = "finalizer:owned-population"
    try:
        # The last ten seconds are reserved for the bounded owned population,
        # its removal, and the final closed projection; no Git/product read here.
        with absolute_phase(owner["deadline"] - 3, "FINAL_CLEANUP_DEADLINE"):
            try:
                validate_population(plan, valid_state)
            except BaseException as error:
                if isinstance(error, Rejected) and "DEADLINE" in error.code:
                    raise
                retain(error)
                discard_public = True
                validate_population(plan, False)
            CURRENT = "finalizer:mandatory-owned-cleanup"
            cleanup = remove_owned(plan, discard_public)
    except BaseException as error:
        retain(error)
    CURRENT = "finalizer:after-cleanup-deadline"
    late = now() >= owner["deadline"]
    if late:
        retain(Rejected("CONTROLLER_DEADLINE_AFTER_CLEANUP"))
    if C is None or R is None:
        print(PROTOCOL + ' {"kind":"finalizer","status":"AUTHORITY_NOT_ADMITTED","diagnosticOnly":true}', flush=True)
        return 1
    result = {"format": 1, "status": "DIAGNOSTIC_FAILED" if S["firstFailure"] else "DIAGNOSTIC_SUBSET_COMPLETE",
              "scope": "CLOSED_EXISTING_ARTIFACT_DIAGNOSTIC_ONLY", "identity": S["identity"],
              "currentApiIdentity": S.get("current"), "historicalProduct": R["product"], "authority": R["freeze"],
              "originalPreflight": "FAILED", "originalOperational": "FAILURE",
              "integralB11": "NOT_QUALIFIED", "full90B": "NOT_RUN_NOT_RATIFIED",
              "mainCompleted": S.get("mainCompleted") is True,
              "stateReadable": valid_state, "unavailableStateDoesNotRecoverOriginalFirstFailure": not valid_state,
              "stateFailure": state_failure, "unadmittedCollectedPublicFilesDiscarded": discard_public,
              "trackedBeforeAndAfterVerified": verified, "sourceAfter": source,
              "independentFreshProcessFinalizer": True, "ownedHelperAndPartFilesRemoved": cleanup,
              "onlyClosedPublicEvidenceRetained": cleanup,
              "firstFailure": S["firstFailure"], "failures": S["failures"],
              "durationSeconds": now() - S["started"], "absoluteControllerSeconds": 300,
              "clockStartsAtOwnedMaterialization": True, "reservedFinalizerSeconds": 30,
              "deadlineExceeded": late, "actualPython": ".".join(map(str, sys.version_info[:3])),
              "assetsDownloadedAgain": False, "assetsExecuted": False, "testsRerun": False,
              "productOrCanonicalCheckersExecuted": False, "globalQualificationDeclared": False,
              "newRawOperationalMemberHashesCalculated": False}
    if not verified or not cleanup or not S.get("mainCompleted"):
        result["status"] = "DIAGNOSTIC_FAILED"
    if late:
        # An expired clock cannot authorize a fresh expensive projection/transport.
        print(PROTOCOL + ' {"kind":"terminal","status":"DEADLINE_EXCEEDED","diagnosticOnly":true}', flush=True)
        return 1
    CURRENT = "finalizer:closed-projection-and-transport"
    with absolute_phase(owner["deadline"], "FINAL_PROJECTION_ABSOLUTE_DEADLINE"):
        write_owned(PUBLIC / "finalization.json", result, exclusive=True)
        wire = transport()
        need(now() < owner["deadline"], "CONTROLLER_DEADLINE_AFTER_PROJECTION")
        sys.stdout.buffer.write(wire)
        sys.stdout.buffer.flush()
        need(now() < owner["deadline"], "CONTROLLER_DEADLINE_AFTER_TRANSPORT")
    return 1 if result["status"] != "DIAGNOSTIC_SUBSET_COMPLETE" else 0

def main():
    need(len(sys.argv) == 2 and sys.argv[1] in ("run", "finalize"), "CONTROLLER_ARGUMENTS")
    return run() if sys.argv[1] == "run" else finalize()

if __name__ == "__main__":
    try:
        sys.exit(main())
    except BaseException as error:
        if isinstance(error, SystemExit):
            raise
        # Never print exception messages, response bodies, paths, credentials or stacks.
        print(PROTOCOL + " " + json.dumps({"kind": "controller-error", **safe_error(error),
              "diagnosticOnly": True}, separators=(",", ":")), flush=True)
        sys.exit(1)
