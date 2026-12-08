#!/usr/bin/env python3
"""Frozen, read-only joint diagnostic; this file is materialized only in RUNNER_TEMP."""
import base64
from contextlib import contextmanager
import ctypes
import hashlib
import io
import ipaddress
import json
import math
import os
from pathlib import Path
import re
import selectors
import signal
import socket
import stat
import struct
import subprocess
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import zipfile

HERE = Path(__file__).resolve().parent
R = None
OWNER = None
PLAN = None
ACTIVE = None
CURRENT = "BOOTSTRAP"
CURRENT_PHASE = None
PRIMARIES = {}
PROTOCOL = "MODULAR_JOINT_TRIAGE_V1"
PHASES = ("SHARED_ADMISSION_AND_MATERIALIZATION", "CANONICAL_READER_DIAGNOSTIC",
          "B9_EXISTING_ARTIFACT_DIAGNOSTIC", "DEBIAN_OUTER_HEADER_DIAGNOSTIC")
ERRORS = ("ADMISSION_REJECTED", "OWNERSHIP_REJECTED", "STATE_REJECTED", "TRACKED_REJECTED",
          "SOURCE_REJECTED", "NETWORK_REJECTED", "ASSET_REJECTED", "ZIP_REJECTED", "JSON_REJECTED",
          "NATIVE_REJECTED", "SCHEMA_REJECTED", "COMMAND_FAILED", "DEADLINE_EXCEEDED",
          "CLEANUP_FAILED", "UNSUPPORTED_STRUCTURE", "OTHER")
OPERATIONS = ("BOOTSTRAP", "ADMISSION", "METADATA", "DOWNLOAD", "ZIP", "CLASSIFICATION",
              "RAW_AR", "NATIVE_HEADERS", "READER", "PROCESS_CLEANUP", "FINALIZATION")

class Rejected(Exception):
    def __init__(self, code):
        self.code = code
        super().__init__(code)

def need(value, code):
    if not value:
        raise Rejected(code)

def now():
    return time.monotonic()

def bounded(deadline, code="DEADLINE_EXCEEDED"):
    need(now() < deadline and (ACTIVE is None or now() < ACTIVE), code)

@contextmanager
def absolute(deadline):
    global ACTIVE
    previous_active = ACTIVE
    effective = min(deadline, previous_active if previous_active is not None else deadline)
    bounded(effective)
    previous_handler = signal.getsignal(signal.SIGALRM)
    previous_remaining, previous_interval = signal.getitimer(signal.ITIMER_REAL)
    previous_deadline = now() + previous_remaining if previous_remaining else None
    def expired(_number, _frame):
        raise Rejected("DEADLINE_EXCEEDED")
    ACTIVE = effective
    signal.signal(signal.SIGALRM, expired)
    signal.setitimer(signal.ITIMER_REAL, max(0.000001, effective - now()))
    propagating = False
    try:
        yield
        bounded(effective)
    except BaseException:
        propagating = True
        raise
    finally:
        signal.setitimer(signal.ITIMER_REAL, 0)
        ACTIVE = previous_active
        signal.signal(signal.SIGALRM, previous_handler)
        if previous_deadline is not None and previous_deadline > now():
            signal.setitimer(signal.ITIMER_REAL, max(0.000001, previous_deadline - now()), previous_interval)
        elif previous_deadline is not None and not propagating:
            raise Rejected("DEADLINE_EXCEEDED")

def pairs(items):
    result = {}
    for key, value in items:
        need(key not in result, "JSON_DUPLICATE")
        result[key] = value
    return result

def finite_float(value):
    result = float(value)
    need(math.isfinite(result), "JSON_NONFINITE")
    return result

def strict(data):
    return json.loads(data.decode("utf-8", errors="strict"), object_pairs_hook=pairs,
                      parse_float=finite_float,
                      parse_constant=lambda _value: (_ for _ in ()).throw(Rejected("JSON_NONFINITE")))

def encoded(value):
    return (json.dumps(value, sort_keys=True, ensure_ascii=True, separators=(",", ":"), allow_nan=False) + "\n").encode("utf-8")

def sha(data):
    return hashlib.sha256(data).hexdigest()

def blob(data):
    return hashlib.sha1(b"blob " + str(len(data)).encode("ascii") + b"\0" + data).hexdigest()

def error_code(error):
    if isinstance(error, Rejected):
        value = error.code
        if value in ERRORS:
            return value
        if "DEADLINE" in value:
            return "DEADLINE_EXCEEDED"
        for prefix, public in (("ZIP", "ZIP_REJECTED"), ("JSON", "JSON_REJECTED"),
                               ("SOURCE", "SOURCE_REJECTED"), ("TRACKED", "TRACKED_REJECTED"),
                               ("NATIVE", "NATIVE_REJECTED"), ("AR", "ASSET_REJECTED"),
                               ("HTTP", "NETWORK_REJECTED"), ("API", "NETWORK_REJECTED")):
            if value.startswith(prefix):
                return public
    if isinstance(error, (TimeoutError, subprocess.TimeoutExpired)):
        return "DEADLINE_EXCEEDED"
    return "OTHER"

def regular(file, mode=0o600, maximum=None):
    item = file.lstat()
    need(stat.S_ISREG(item.st_mode) and not stat.S_ISLNK(item.st_mode)
         and stat.S_IMODE(item.st_mode) == mode and item.st_nlink == 1, "OWNERSHIP_REJECTED")
    if maximum is not None:
        need(item.st_size <= maximum, "OWNERSHIP_REJECTED")
    return item

def read_owned(name, maximum=1048576):
    need(isinstance(name, str) and re.fullmatch(r"[a-z0-9][a-z0-9.-]*", name), "OWNERSHIP_REJECTED")
    file = HERE / name
    before = regular(file, maximum=maximum)
    data = file.read_bytes()
    after = regular(file, maximum=maximum)
    need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
         (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns)
         and len(data) == before.st_size, "OWNERSHIP_REJECTED")
    return data

def write_owned(name, value):
    data = encoded(value)
    need(len(data) <= 1048576 and re.fullmatch(r"[a-z0-9][a-z0-9.-]*", name), "OWNERSHIP_REJECTED")
    target = HERE / name
    temporary = HERE / (name + ".next")
    if target.exists():
        regular(target, maximum=1048576)
    with temporary.open("xb") as stream:
        os.chmod(temporary, 0o600)
        stream.write(data)
        stream.flush()
    os.replace(temporary, target)

def ids():
    run = os.environ.get("GITHUB_RUN_ID", "")
    attempt = os.environ.get("GITHUB_RUN_ATTEMPT", "")
    qualification = os.environ.get("GITHUB_SHA", "")
    need(re.fullmatch(r"[1-9][0-9]{0,19}", run) and re.fullmatch(r"[1-9][0-9]{0,5}", attempt)
         and re.fullmatch(r"[0-9a-f]{40}", qualification), "OWNERSHIP_REJECTED")
    return {"run": int(run), "attempt": int(attempt), "qualification": qualification}

def own(plan_sha):
    global OWNER, PLAN, R
    identity = ids()
    temp = Path(os.environ["RUNNER_TEMP"]).resolve(strict=True)
    expected = temp / ("modular-joint-triage-" + str(identity["run"]) + "-" + str(identity["attempt"]))
    need(HERE == expected and HERE.resolve(strict=True) == expected, "OWNERSHIP_REJECTED")
    item = HERE.lstat()
    need(stat.S_ISDIR(item.st_mode) and stat.S_IMODE(item.st_mode) == 0o700, "OWNERSHIP_REJECTED")
    owner = strict(read_owned("owner.json", 16384))
    need(set(owner) == {"format", "identity", "planSha256", "origin", "globalDeadline", "workDeadline"},
         "OWNERSHIP_REJECTED")
    need(owner["format"] == 1 and owner["identity"] == identity and owner["planSha256"] == plan_sha,
         "OWNERSHIP_REJECTED")
    need(type(owner["origin"]) in (int, float) and math.isfinite(owner["origin"]) and 0 < owner["origin"] <= now()
         and owner["globalDeadline"] == owner["origin"] + 1080
         and owner["workDeadline"] == owner["origin"] + 1020, "OWNERSHIP_REJECTED")
    plan_data = read_owned("plan.json", 65536)
    need(sha(plan_data) == plan_sha, "OWNERSHIP_REJECTED")
    plan = strict(plan_data)
    need(plan["format"] == 1 and plan["freeze"] == "b1a8861c2222492248b2af79b82911daac9939be"
         and set(plan["payloads"]) == {"controller.py", "reader.mjs", "runtime.json"}, "OWNERSHIP_REJECTED")
    for name, pin in plan["payloads"].items():
        data = read_owned(name, 262144)
        need(len(data) == pin["bytes"] and sha(data) == pin["sha256"] and blob(data) == pin["blob"], "SOURCE_REJECTED")
        need(data.decode("utf-8").encode("utf-8") == data, "SOURCE_REJECTED")
    runtime = strict(read_owned("runtime.json", 65536))
    OWNER, PLAN, R = owner, plan, runtime
    return owner

def git(args, deadline, maximum=16777216):
    bounded(deadline)
    root = str(Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True))
    with absolute(deadline):
        result = subprocess.run(["git", "--no-optional-locks", "--no-replace-objects", "-C", root, *args],
                                stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                timeout=max(0.001, min(15, deadline - now())), check=False)
        need(result.returncode == 0 and len(result.stdout) <= maximum and len(result.stderr) <= maximum, "TRACKED_REJECTED")
        return result.stdout

def git_text(args, deadline):
    return git(args, deadline).decode("utf-8", errors="strict").strip()

def tracked(deadline):
    root = Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True)
    qualification = ids()["qualification"]
    need(git_text(["rev-parse", "HEAD"], deadline) == qualification, "TRACKED_REJECTED")
    tree = git_text(["rev-parse", "HEAD^{tree}"], deadline)
    entries = git(["ls-tree", "-r", "-z", "--full-tree", "HEAD"], deadline).split(b"\0")
    expected_index = {}
    for record in entries:
        bounded(deadline)
        if not record:
            continue
        header, raw_path = record.split(b"\t", 1)
        mode, kind, expected = header.decode("ascii").split(" ")
        relative = raw_path.decode("utf-8", errors="strict")
        need(kind == "blob" and mode in ("100644", "100755", "120000")
             and not relative.startswith("/") and "\\" not in relative
             and all(x not in ("", ".", "..") for x in relative.split("/")), "TRACKED_REJECTED")
        file = root / relative
        need(file.parent.resolve(strict=True) == file.parent, "TRACKED_REJECTED")
        item = file.lstat()
        if mode == "120000":
            need(stat.S_ISLNK(item.st_mode), "TRACKED_REJECTED")
            observed = blob(os.readlink(file).encode("utf-8"))
        else:
            need(stat.S_ISREG(item.st_mode) and bool(item.st_mode & 0o111) == (mode == "100755"), "TRACKED_REJECTED")
            digest = hashlib.sha1(b"blob " + str(item.st_size).encode("ascii") + b"\0")
            count = 0
            with preserving_close(file.open("rb")) as stream:
                before = os.fstat(stream.fileno())
                while True:
                    bounded(deadline)
                    chunk = stream.read(1048576)
                    if not chunk:
                        break
                    count += len(chunk)
                    digest.update(chunk)
                after = os.fstat(stream.fileno())
            need(count == item.st_size and (item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns) ==
                 (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) ==
                 (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns), "TRACKED_REJECTED")
            observed = digest.hexdigest()
        need(observed == expected, "TRACKED_REJECTED")
        expected_index[relative] = (mode, expected)
    actual_index = {}
    for record in git(["ls-files", "--stage", "-z"], deadline).split(b"\0"):
        if not record:
            continue
        header, raw_path = record.split(b"\t", 1)
        mode, entry_blob, stage = header.decode("ascii").split()
        name = raw_path.decode("utf-8")
        need(stage == "0" and name not in actual_index, "TRACKED_REJECTED")
        actual_index[name] = (mode, entry_blob)
    need(actual_index == expected_index and not git(["ls-files", "--others", "--exclude-standard", "-z"], deadline),
         "TRACKED_REJECTED")
    index_path = Path(git_text(["rev-parse", "--path-format=absolute", "--git-path", "index"], deadline))
    index_item = index_path.lstat()
    need(stat.S_ISREG(index_item.st_mode) and not stat.S_ISLNK(index_item.st_mode), "TRACKED_REJECTED")
    index = index_path.read_bytes()
    refs = git(["for-each-ref", "--format=%(refname) %(objectname)"], deadline)
    head = git(["rev-parse", "--symbolic-full-name", "HEAD"], deadline)
    bounded(deadline)
    return {"head": qualification, "tree": tree, "trackedCount": len(expected_index),
            "indexSha256": sha(index), "indexMode": stat.S_IMODE(index_item.st_mode),
            "refsSha256": sha(refs), "headReferenceSha256": sha(head)}

def source_pin(pin, deadline):
    bounded(deadline)
    root = Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True)
    file = root / pin["path"]
    need(file.resolve(strict=True) == file, "SOURCE_REJECTED")
    item = file.lstat()
    need(stat.S_ISREG(item.st_mode) and not item.st_mode & 0o111, "SOURCE_REJECTED")
    data = file.read_bytes()
    need(len(data) == pin["bytes"] and blob(data) == pin["blob"] and sha(data) == pin["sha256"], "SOURCE_REJECTED")
    return data

def usage():
    value = strict(read_owned("usage.json", 16384))
    need(set(value) == {"calls", "bytes", "inflight"} and type(value["calls"]) is int and 0 <= value["calls"] <= 128
         and type(value["bytes"]) is int and 0 <= value["bytes"] <= 16777216, "STATE_REJECTED")
    return value

def progress(phase, operation):
    global CURRENT, CURRENT_PHASE
    need(phase in PHASES and operation in OPERATIONS, "STATE_REJECTED")
    CURRENT, CURRENT_PHASE = operation, phase
    write_owned("phase-progress.json", {"phase": phase, "operation": operation})

def capture_resource_failure(error):
    if CURRENT_PHASE in PHASES:
        remember(closed_failure(CURRENT_PHASE, CURRENT, error_code(error)))

@contextmanager
def preserving_close(resource):
    first = None
    try:
        yield resource
    except BaseException as error:
        first = error
        capture_resource_failure(error)
    finally:
        try:
            resource.close()
        except BaseException as error:
            if first is None:
                first = error
                capture_resource_failure(error)
    if first is not None:
        raise first

class NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        return None

def allowed_routes():
    identity = ids()
    result = {""}
    result.update("git/commits/" + value for value in
                  (identity["qualification"], R["freeze"], R["product"], R["debian"]["input"]["predecessor"]["source"]))
    result.update("git/trees/" + value for value in (R["freezeTree"], R["productTree"]))
    inputs = [dict(run=identity["run"], attempt=identity["attempt"]), *R["historical"].values()]
    for item in inputs:
        prefix = "actions/runs/" + str(item["run"]) + "/attempts/" + str(item["attempt"])
        result.update((prefix, prefix + "/jobs?per_page=100"))
        if "head" in item:
            result.add("git/commits/" + item["head"])
    asset = R["debian"]["input"]["asset"]
    release = R["debian"]["input"]["release"]
    result.update(("actions/artifacts/16131555975", "actions/artifacts/16131555975/zip",
                   "releases/" + str(asset["releaseId"]), "releases/assets/" + str(asset["id"]),
                   "git/tags/" + release["annotatedTag"], "git/ref/tags/" + release["tag"]))
    return result

def open_http(url, headers, deadline):
    bounded(deadline)
    opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
    try:
        response = opener.open(urllib.request.Request(url, headers=headers, method="GET"),
                               timeout=max(0.001, min(15, deadline - now())))
    except urllib.error.HTTPError as error:
        with preserving_close(error):
            if error.code == 302:
                locations = error.headers.get_all("Location", [])
                need(len(locations) == 1, "HTTP_REDIRECT")
                return locations[0]
            raise Rejected("NETWORK_REJECTED")
    try:
        need(response.status == 200 and response.headers.get("Content-Encoding", "identity").lower() == "identity",
             "HTTP_STATUS")
        peer = response.fp.raw._sock.getpeername()[0]
        need(ipaddress.ip_address(peer).is_global, "HTTP_ADDRESS")
        return response
    except BaseException as error:
        capture_resource_failure(error)
        try:
            response.close()
        except BaseException:
            pass
        raise error

def api(route, deadline):
    need(route in allowed_routes(), "API_ROUTE")
    value = usage()
    need(value["inflight"] is None and value["calls"] < 128, "API_LIMIT")
    maximum = min(4194304, 16777216 - value["bytes"])
    need(maximum > 0, "API_LIMIT")
    value["calls"] += 1
    value["inflight"] = {"kind": "PYTHON_METADATA", "maximum": maximum}
    write_owned("usage.json", value)
    token = os.environ.get("GH_TOKEN", "")
    need(token, "API_CREDENTIAL")
    url = "https://api.github.com/repos/" + R["repository"] + ("/" + route if route else "")
    headers = {"Authorization": "Bearer " + token, "Accept": "application/vnd.github+json",
               "X-GitHub-Api-Version": "2022-11-28", "Accept-Encoding": "identity"}
    with absolute(deadline):
        response = open_http(url, headers, deadline)
        need(not isinstance(response, str), "HTTP_METADATA_REDIRECT")
        with preserving_close(response):
            need("next" not in response.headers.get("Link", ""), "API_PAGINATION")
            length = response.headers.get("Content-Length")
            need(length is None or re.fullmatch(r"[0-9]+", length) and int(length) <= maximum, "HTTP_SIZE")
            chunks = []
            count = 0
            while True:
                chunk = response.read(min(65536, maximum - count + 1))
                if not chunk:
                    break
                count += len(chunk)
                need(count <= maximum, "HTTP_SIZE")
                chunks.append(chunk)
        value["bytes"] += count
        value["inflight"] = None
        write_owned("usage.json", value)
        data = b"".join(chunks)
        bounded(deadline)
        return strict(data)

def safe_redirect(location, provider):
    need(isinstance(location, str) and len(location) <= 8192
         and not any(ord(char) < 32 or ord(char) == 127 for char in location), "HTTP_REDIRECT")
    parsed = urllib.parse.urlsplit(location)
    host = parsed.hostname or ""
    need(parsed.scheme == "https" and parsed.username is None and parsed.password is None
         and parsed.port in (None, 443) and not parsed.fragment, "HTTP_REDIRECT")
    need(host == "release-assets.githubusercontent.com" if provider == "release"
         else host.endswith(".blob.core.windows.net") and host != ".blob.core.windows.net", "HTTP_HOST")
    try:
        ipaddress.ip_address(host)
    except ValueError:
        pass
    else:
        raise Rejected("NETWORK_REJECTED")
    addresses = socket.getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    need(addresses and all(ipaddress.ip_address(item[4][0]).is_global for item in addresses), "HTTP_ADDRESS")
    return location

def acquire(route, provider, expected, file, deadline):
    need(route in allowed_routes(), "API_ROUTE")
    need(file.parent.resolve(strict=True) == file.parent and not file.exists(), "OWNERSHIP_REJECTED")
    token = os.environ.get("GH_TOKEN", "")
    need(token, "API_CREDENTIAL")
    url = "https://api.github.com/repos/" + R["repository"] + "/" + route
    headers = {"Authorization": "Bearer " + token, "Accept": "application/octet-stream",
               "X-GitHub-Api-Version": "2022-11-28", "Accept-Encoding": "identity"}
    value = usage()
    need(value["inflight"] is None and value["calls"] < 128, "API_LIMIT")
    value["calls"] += 1
    write_owned("usage.json", value)
    with absolute(deadline):
        response = open_http(url, headers, deadline)
        if isinstance(response, str):
            location = safe_redirect(response, provider)
            # No credential crosses the API origin. A second redirect is rejected.
            response = open_http(location, {"Accept": "application/octet-stream", "Accept-Encoding": "identity"}, deadline)
            need(not isinstance(response, str), "HTTP_SECOND_REDIRECT")
        digest = hashlib.sha256()
        count = 0
        with preserving_close(response), preserving_close(file.open("xb")) as stream:
            os.chmod(file, 0o600)
            length = response.headers.get("Content-Length")
            need(length is None or re.fullmatch(r"[0-9]+", length) and int(length) == expected["bytes"], "HTTP_SIZE")
            while True:
                chunk = response.read(min(1048576, expected["bytes"] - count + 1))
                if not chunk:
                    break
                count += len(chunk)
                need(count <= expected["bytes"], "ASSET_REJECTED")
                stream.write(chunk)
                digest.update(chunk)
            stream.flush()
        need(count == expected["bytes"] and digest.hexdigest() == expected["sha256"], "ASSET_REJECTED")
        item = regular(file)
        second = hashlib.sha256()
        total = 0
        with preserving_close(file.open("rb")) as stream:
            before = os.fstat(stream.fileno())
            while True:
                bounded(deadline)
                chunk = stream.read(1048576)
                if not chunk:
                    break
                second.update(chunk)
                total += len(chunk)
            after = os.fstat(stream.fileno())
        identity = (item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns)
        need(identity == (before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns)
             == (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns)
             and total == expected["bytes"] and second.hexdigest() == expected["sha256"], "ASSET_REJECTED")
        bounded(deadline)
        return identity

def zip_end(data):
    position = data.rfind(b"PK\x05\x06", max(0, len(data) - 65557))
    need(position >= 0 and position + 22 <= len(data), "ZIP_END")
    signature, disk, central_disk, local_count, total_count, size, offset, comment = struct.unpack_from("<4s4H2IH", data, position)
    need(signature == b"PK\x05\x06" and position + 22 + comment == len(data)
         and disk == 0 and central_disk == 0 and local_count == total_count, "ZIP_SINGLE_DISK")
    central_end = position
    if position >= 20 and data[position - 20:position - 16] == b"PK\x06\x07":
        _signature, locator_disk, start, disks = struct.unpack_from("<4sIQI", data, position - 20)
        need(locator_disk == 0 and disks == 1 and 0 <= start <= position - 20 - 56, "ZIP64_LOCATOR")
        fields = struct.unpack_from("<4sQ2H2I4Q", data, start)
        sig, record_size, _made, _version, z_disk, z_central_disk, z_local_count, z_total_count, z_size, z_offset = fields
        need(sig == b"PK\x06\x06" and record_size >= 44 and start + 12 + record_size == position - 20
             and z_disk == 0 and z_central_disk == 0 and z_local_count == z_total_count, "ZIP64_END")
        need(total_count in (65535, z_total_count) and size in (0xffffffff, z_size)
             and offset in (0xffffffff, z_offset), "ZIP64_CONCORDANCE")
        total_count, size, offset, central_end = z_total_count, z_size, z_offset, start
    else:
        need(total_count != 65535 and size != 0xffffffff and offset != 0xffffffff, "ZIP64_MISSING")
    need(0 < total_count <= 2048 and offset >= 0 and size >= 0 and offset + size == central_end, "ZIP_CENTRAL_BOUND")
    return total_count, offset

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
    expected_count, expected_offset = zip_end(data)
    archive = zipfile.ZipFile(io.BytesIO(data), "r")
    try:
        infos = archive.infolist()
        need(len(infos) == expected_count and archive.start_dir == expected_offset, "ZIP_CENTRAL_CONCORDANCE")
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
            with preserving_close(archive.open(info, "r")):
                pass
            offsets.add(info.header_offset)
            canonical_names.add(canonical)
            result[name] = info
        return archive, result, total
    except BaseException as error:
        capture_resource_failure(error)
        try:
            archive.close()
        except BaseException:
            pass
        raise error

def read_member(archive, info, maximum, deadline):
    need(info.file_size <= maximum and not info.is_dir(), "MEMBER_READ_BOUND")
    bounded(deadline, "MEMBER_READ_DEADLINE")
    with preserving_close(archive.open(info, "r")) as stream:
        data = stream.read(info.file_size + 1)
        need(len(data) == info.file_size and stream.read(1) == b"", "MEMBER_EXACT_SIZE")
    bounded(deadline, "MEMBER_CRC_COMPLETE_DEADLINE")
    # ZipExtFile validates CRC32 at EOF. Raw operational members are never SHA/Git hashed.
    return data




def historical(item, deadline):
    prefix = "actions/runs/" + str(item["run"]) + "/attempts/" + str(item["attempt"])
    run = api(prefix, deadline)
    need(run["id"] == item["run"] and run["run_attempt"] == item["attempt"]
         and run["head_sha"] == item["head"] and run["head_branch"] == item["branch"]
         and run["path"] == item["workflowPath"] and run["event"] == "push"
         and run["status"] == "completed" and run["conclusion"] == "failure"
         and run["repository"]["full_name"] == R["repository"]
         and run["repository"]["id"] == R["repositoryId"], "ADMISSION_REJECTED")
    page = api(prefix + "/jobs?per_page=100", deadline)
    need(page["total_count"] == len(page["jobs"]), "ADMISSION_REJECTED")
    matches = [value for value in page["jobs"] if value["id"] == item["job"]]
    need(len(matches) == 1, "ADMISSION_REJECTED")
    job = matches[0]
    need(job["run_id"] == item["run"] and job["run_attempt"] == item["attempt"]
         and job["head_sha"] == item["head"] and job["status"] == "completed"
         and job["conclusion"] == "failure", "ADMISSION_REJECTED")
    commit = api("git/commits/" + item["head"], deadline)
    need([value["sha"] for value in commit["parents"]] == [R["product"]], "ADMISSION_REJECTED")
    if "qualificationTree" in item:
        need(commit["tree"]["sha"] == item["qualificationTree"], "ADMISSION_REJECTED")

def admission(deadline):
    progress(PHASES[0], "ADMISSION")
    need(sys.platform == "linux" and sys.version_info[:2] == (3, 12)
         and os.environ.get("RUNNER_OS") == "Linux" and os.environ.get("RUNNER_ARCH") == "X64"
         and os.environ.get("CI") == "true", "ADMISSION_REJECTED")
    version = subprocess.run(["bun", "--version"], cwd=HERE, stdin=subprocess.DEVNULL,
                             stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                             timeout=max(0.001, min(5, deadline - now())), check=False)
    need(version.returncode == 0 and version.stdout.strip() == b"1.3.14" and not version.stderr, "ADMISSION_REJECTED")
    root = Path(os.environ["GITHUB_WORKSPACE"]).resolve(strict=True)
    need(root != HERE and root not in HERE.parents and HERE not in root.parents, "ADMISSION_REJECTED")
    for key in ("GIT_DIR", "GIT_WORK_TREE", "GIT_INDEX_FILE"):
        need(key not in os.environ, "ADMISSION_REJECTED")
    identity = ids()
    need(os.environ.get("GITHUB_REPOSITORY") == R["repository"] and os.environ.get("GITHUB_EVENT_NAME") == "push"
         and os.environ.get("GITHUB_REF") == "refs/heads/" + R["branch"]
         and os.environ.get("GITHUB_WORKFLOW_SHA") == identity["qualification"]
         and os.environ.get("GITHUB_WORKFLOW_REF") ==
         R["repository"] + "/" + R["workflow"] + "@refs/heads/" + R["branch"]
         and os.environ.get("GITHUB_JOB") == R["job"], "ADMISSION_REJECTED")
    event_file = Path(os.environ["GITHUB_EVENT_PATH"])
    need(event_file.stat().st_size <= 4194304, "ADMISSION_REJECTED")
    event = strict(event_file.read_bytes())
    need(event.get("after") == identity["qualification"] and event.get("deleted") is False
         and event.get("ref") == "refs/heads/" + R["branch"]
         and event.get("repository", {}).get("id") == R["repositoryId"]
         and event["repository"].get("full_name") == R["repository"], "ADMISSION_REJECTED")
    need(git_text(["rev-list", "--parents", "-n", "1", identity["qualification"]], deadline).split()
         == [identity["qualification"], R["freeze"]], "ADMISSION_REJECTED")
    need(git_text(["rev-list", "--parents", "-n", "1", R["freeze"]], deadline).split()
         == [R["freeze"], R["product"]], "ADMISSION_REJECTED")
    need(git_text(["rev-parse", R["freeze"] + "^{tree}"], deadline) == R["freezeTree"]
         and git_text(["rev-parse", R["product"] + "^{tree}"], deadline) == R["productTree"], "ADMISSION_REJECTED")
    need(git(["diff-tree", "--no-commit-id", "--name-status", "-r", "-z", R["freeze"], identity["qualification"]], deadline)
         == b"A\0" + R["workflow"].encode() + b"\0", "ADMISSION_REJECTED")
    writer = git(["ls-tree", "-z", identity["qualification"], "--", R["workflow"]], deadline).split(b"\0")
    need(len(writer) == 2 and writer[-1] == b"" and writer[0].split(b"\t")[0].startswith(b"100644 blob ")
         and writer[0].split(b"\t")[1] == R["workflow"].encode(), "ADMISSION_REJECTED")
    changes = git(["diff-tree", "--no-commit-id", "--name-only", "-r", "-z", R["product"], R["freeze"]], deadline)
    need(sorted(value.decode() for value in changes.split(b"\0") if value)
         == sorted((R["central"]["path"], R["companion"]["path"])), "ADMISSION_REJECTED")
    for pin in [R["central"], R["companion"], R["agents"], *R["sourcePins"]]:
        source_pin(pin, deadline)
    companion = strict((root / R["companion"]["path"]).read_bytes())
    need(companion["writer"]["path"] == R["workflow"] and companion["writer"]["branch"] == R["branch"]
         and companion["writer"]["mode"] == "100644" and companion["reader"]["exactConfig"] == R["reader"]["config"],
         "SOURCE_REJECTED")
    workflow = (root / R["workflow"]).read_text(encoding="utf-8")
    plan_literal = re.findall(r'^\s+PLAN_B64 = "([A-Za-z0-9+/=]+)"$', workflow, re.M)
    need(len(plan_literal) == 1 and base64.b64decode(plan_literal[0], validate=True) == read_owned("plan.json", 65536),
         "SOURCE_REJECTED")
    part_literals = re.findall(r'^\s+PART_NAME = "([0-9]{4}\.b64)"\n\s+PART_DATA = "([A-Za-z0-9+/=]+)"$', workflow, re.M)
    need([value[0] for value in part_literals] == [value["name"] for value in PLAN["parts"]], "SOURCE_REJECTED")
    for pair, pin in zip(part_literals, PLAN["parts"]):
        data = pair[1].encode("ascii")
        need(len(data) == pin["bytes"] and sha(data) == pin["sha256"], "SOURCE_REJECTED")
        file = HERE / "parts" / pair[0]
        regular(file)
        need(file.read_bytes() == data, "SOURCE_REJECTED")
    before = tracked(deadline)
    write_owned("tracked-before.json", before)
    progress(PHASES[0], "METADATA")
    repository = api("", deadline)
    need(repository["id"] == R["repositoryId"] and repository["full_name"] == R["repository"], "ADMISSION_REJECTED")
    prefix = "actions/runs/" + str(identity["run"]) + "/attempts/" + str(identity["attempt"])
    run = api(prefix, deadline)
    need(run["id"] == identity["run"] and run["run_attempt"] == identity["attempt"]
         and run["head_sha"] == identity["qualification"] and run["head_branch"] == R["branch"]
         and run["path"] == R["workflow"] and run["event"] == "push"
         and run["repository"]["id"] == R["repositoryId"] and run["repository"]["full_name"] == R["repository"],
         "ADMISSION_REJECTED")
    page = api(prefix + "/jobs?per_page=100", deadline)
    need(page["total_count"] == len(page["jobs"]), "ADMISSION_REJECTED")
    jobs = [job for job in page["jobs"] if job["name"] == R["job"]]
    need(len(jobs) == 1, "ADMISSION_REJECTED")
    job = jobs[0]
    need(job["run_id"] == identity["run"] and job["run_attempt"] == identity["attempt"]
         and job["head_sha"] == identity["qualification"], "ADMISSION_REJECTED")
    commit = api("git/commits/" + identity["qualification"], deadline)
    need(commit["tree"]["sha"] == before["tree"]
         and [value["sha"] for value in commit["parents"]] == [R["freeze"]], "ADMISSION_REJECTED")
    for item in R["historical"].values():
        historical(item, deadline)
    bounded(deadline)
    return {"format": 1, "status": "PASS", "identity": {**identity, "job": job["id"], "tree": before["tree"]},
            "authorityFreeze": R["freeze"], "authorityTree": R["freezeTree"],
            "historicalProduct": R["product"], "historicalProductTree": R["productTree"],
            "sourceValidated": True, "historicalFailuresUnchanged": True, "newQualificationDeclared": False}

def classify_b9(message):
    graphs = R["b9"]["graphs"]
    names = [(scan, "file", item, scan + ".file." + item)
             for scan in graphs["scan"] for item in graphs["file"]]
    names += [(scan, "package", item, scan + ".package." + item)
              for scan in graphs["scan"] for item in graphs["package"]]
    matches = []
    def add(code, matches_value, scan=None, group=None, graph=None):
        if matches_value:
            matches.append({"code": code, "scan": scan, "graphKind": group, "graph": graph})
    fixed = {
        "RENAME_MAP_NOT_BIJECTIVE": "Rename normalization is not bijective",
        "NON_BIJECTIVE_PHYSICAL_SCC": "Non-bijective physical SCC projection",
        "GENERATED_INDETERMINATE_LOADER": "Generated source has an indeterminate loader",
        "CANDIDATE_SCAN_INCOMPLETE": "Candidate graph scan incomplete",
        "WORKER_OUTPUT_SIZE_REJECTED": "Unexpected worker result size",
        "CANDIDATE_WORKER_REJECTED": "B9 worker failed: candidate-graph",
    }
    for code, text in fixed.items():
        add(code, message == text)
    add("NEW_CORE_INDETERMINATE_LOADER", message.startswith("New Core indeterminate loader: "))
    add("CHANGED_CORE_UNPROVED_LOADER", message.startswith("Changed Core source retains an unproved computed loader: "))
    for scan in graphs["scan"]:
        add("CORE_REACHES_TOOLKIT", message.startswith("Candidate Core reaches Toolkit in " + scan + " graph: "), scan)
        for graph in graphs["file"]:
            add("GENERATED_PHYSICAL_SELF_EDGE",
                message.startswith("Physical generated-source self-edge: " + scan + "." + graph + ": "),
                scan, "file", graph)
    for graph in graphs["file"]:
        add("GENERATED_PHYSICAL_CYCLE", message == "Physical generated-source cycle: " + graph, None, "file", graph)
    for scan, group, graph, full in names:
        add("NEW_OR_ENLARGED_SCC", message.startswith("New or enlarged SCC in " + full + ": "), scan, group, graph)
        add("GENERATED_ENTERED_PHYSICAL_CYCLE", message == "Generated source entered a physical cycle in " + full, scan, group, graph)
        add("PHYSICAL_CYCLE_COLLAPSED", message == "Physical cycle collapsed under source projection in " + full, scan, group, graph)
        add("NEW_SELF_EDGE", message.startswith("New self-edge in " + full + ": "), scan, group, graph)
    need(len(matches) <= 1, "SCHEMA_REJECTED")
    return matches[0] if matches else {"code": "UNCLASSIFIED_MESSAGE_OMITTED", "scan": None, "graphKind": None, "graph": None}

def b9_phase(started, deadline):
    item = R["b9"]["input"]
    expected = item["artifact"]
    member = R["b9"]["member"]
    progress(PHASES[2], "METADATA")
    metadata_deadline = min(started + 45, deadline - 135)
    artifact = api("actions/artifacts/" + str(expected["id"]), metadata_deadline)
    need(artifact["id"] == expected["id"] and artifact["name"] == expected["name"]
         and artifact["size_in_bytes"] == expected["bytes"] and artifact.get("digest") == "sha256:" + expected["sha256"]
         and artifact["expired"] is False and artifact["workflow_run"]["id"] == item["run"]
         and artifact["workflow_run"]["head_sha"] == item["head"]
         and artifact["workflow_run"]["head_branch"] == item["branch"], "ASSET_REJECTED")
    progress(PHASES[2], "DOWNLOAD")
    file = HERE / "private" / "b9" / "input.zip"
    download_deadline = min(now() + 90, deadline - 45)
    acquire("actions/artifacts/" + str(expected["id"]) + "/zip", "artifact", expected, file, download_deadline)
    progress(PHASES[2], "ZIP")
    parse_deadline = min(now() + 30, deadline - 15)
    with absolute(parse_deadline):
        data = file.read_bytes()
        archive, infos, _total = zip_index(data, {"archive": R["b9"]["archive"]}, parse_deadline)
        try:
            need(member["path"] in infos, "ZIP_REJECTED")
            info = infos[member["path"]]
            need(info.file_size == member["expectedExpandedBytes"]
                 and info.compress_size == member["expectedCompressedBytes"] and info.compress_type == member["method"], "ZIP_REJECTED")
            raw = read_member(archive, info, member["expectedExpandedBytes"], parse_deadline)
            value = strict(raw)
            need(type(value) is dict and sorted(value) == sorted(member["schemaKeys"])
                 and value["phase"] == member["expectedPhase"] and type(value["message"]) is str
                 and len(value["message"].encode("utf-8")) <= 152 and type(value["time"]) is str
                 and re.fullmatch(r"[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}\.[0-9]{3}Z", value["time"]),
                 "SCHEMA_REJECTED")
            progress(PHASES[2], "CLASSIFICATION")
            classification = classify_b9(value["message"])
            result = {"format": 1, "phase": PHASES[2], "status": "PASS",
                      "source": R["b9"]["source"], "artifact": expected,
                      "member": {"path": member["path"], "bytes": info.file_size,
                                 "compressedBytes": info.compress_size, "method": info.compress_type},
                      "selectedMemberCrcValidated": True, "rawMemberHashesComputed": False,
                      "originalPhase": member["expectedPhase"], "classification": classification,
                      "rawMessageOmitted": True, "originalFailureChanged": False,
                      "causeEstablished": classification["code"] != "UNCLASSIFIED_MESSAGE_OMITTED",
                      "productCorrectionEstablished": False, "newQualificationDeclared": False}
        except BaseException as error:
            first = error
            remember(closed_failure(PHASES[2], CURRENT, error_code(error)))
        else:
            first = None
        finally:
            try:
                archive.close()
            except BaseException as error:
                if first is None:
                    first = error
                    remember(closed_failure(PHASES[2], CURRENT, error_code(error)))
        if first is not None:
            raise first
        bounded(parse_deadline)
    return result

def ar_role(name):
    if name == b"debian-binary":
        return "DEBIAN_BINARY", "NONE"
    for base, role in ((b"control.tar", "CONTROL"), (b"data.tar", "DATA")):
        for suffix, compression in ((b"", "NONE"), (b".gz", "GZ"), (b".xz", "XZ"), (b".zst", "ZST"), (b".bz2", "BZ2")):
            if name == base + suffix:
                return role, compression
    return "OTHER", "OTHER"

def raw_ar(file, identity, deadline):
    rows = []
    names = []
    unsupported = False
    with preserving_close(file.open("rb")) as stream:
        before = os.fstat(stream.fileno())
        need((before.st_dev, before.st_ino, before.st_size, before.st_mtime_ns) == identity, "ASSET_REJECTED")
        need(stream.read(8) == b"!<arch>\n", "AR_MAGIC")
        offset = 8
        while offset < identity[2]:
            bounded(deadline)
            need(len(rows) < 16 and offset + 60 <= identity[2], "AR_BOUND")
            stream.seek(offset)
            header = stream.read(60)
            need(len(header) == 60 and header[58:60] == b"\x60\n", "AR_HEADER")
            mode_raw = header[40:48].strip(b" ")
            size_raw = header[48:58].strip(b" ")
            need(re.fullmatch(rb"[0-7]+", mode_raw) and re.fullmatch(rb"[0-9]+", size_raw), "AR_NUMERIC")
            mode = int(mode_raw, 8)
            size = int(size_raw, 10)
            data_offset = offset + 60
            next_offset = data_offset + size + (size % 2)
            need(0 <= mode <= 0xffffffff and 0 <= size <= identity[2]
                 and offset < next_offset <= identity[2], "AR_BOUND")
            raw_name = header[:16].rstrip(b" ")
            special = (raw_name.startswith(b"/") or raw_name.startswith(b"#1/") or raw_name.startswith(b"__.SYMDEF"))
            unsupported = unsupported or special
            name = raw_name[:-1] if raw_name.endswith(b"/") else raw_name
            role, compression = ("OTHER", "OTHER") if special else ar_role(name)
            padding = True
            if size % 2:
                stream.seek(data_offset + size)
                padding = stream.read(1) == b"\n"
            rows.append({"ordinal": len(rows) + 1, "role": role, "compression": compression,
                         "headerOffset": offset, "dataOffset": data_offset, "size": size,
                         "nextHeaderOffset": next_offset, "rawMode": mode,
                         "rawTypeBits": stat.S_IFMT(mode), "paddingConcordant": padding})
            names.append(name)
            offset = next_offset
        need(offset == identity[2] and rows, "AR_BOUND")
        after = os.fstat(stream.fileno())
        need((after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns) == identity, "ASSET_REJECTED")
    return rows, names, unsupported

def native_library(deadline):
    base = Path("/usr/lib/x86_64-linux-gnu")
    actual = (base / "libarchive.so.13").resolve(strict=True)
    need(actual.parent == base and actual.resolve(strict=True) == actual, "NATIVE_LOCATION")
    item = actual.lstat()
    need(stat.S_ISREG(item.st_mode) and not stat.S_ISLNK(item.st_mode) and 0 < item.st_size <= 16777216, "NATIVE_LIBRARY")
    data = actual.read_bytes()
    after = actual.lstat()
    need(len(data) == item.st_size and (item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns) ==
         (after.st_dev, after.st_ino, after.st_size, after.st_mtime_ns), "NATIVE_LIBRARY")
    bounded(deadline)
    library = ctypes.CDLL(str(actual))
    specs = {
        "archive_version_number": (ctypes.c_int, []),
        "archive_read_new": (ctypes.c_void_p, []),
        "archive_read_support_format_ar": (ctypes.c_int, [ctypes.c_void_p]),
        "archive_read_support_filter_none": (ctypes.c_int, [ctypes.c_void_p]),
        "archive_read_open_fd": (ctypes.c_int, [ctypes.c_void_p, ctypes.c_int, ctypes.c_size_t]),
        "archive_read_next_header": (ctypes.c_int, [ctypes.c_void_p, ctypes.POINTER(ctypes.c_void_p)]),
        "archive_read_data_skip": (ctypes.c_int, [ctypes.c_void_p]),
        "archive_read_free": (ctypes.c_int, [ctypes.c_void_p]),
        "archive_format": (ctypes.c_int, [ctypes.c_void_p]),
        "archive_entry_pathname_utf8": (ctypes.c_char_p, [ctypes.c_void_p]),
        "archive_entry_mode": (ctypes.c_uint, [ctypes.c_void_p]),
        "archive_entry_filetype": (ctypes.c_uint, [ctypes.c_void_p]),
        "archive_entry_size": (ctypes.c_int64, [ctypes.c_void_p]),
        "archive_entry_hardlink_utf8": (ctypes.c_char_p, [ctypes.c_void_p]),
        "archive_entry_symlink_utf8": (ctypes.c_char_p, [ctypes.c_void_p]),
    }
    for name, (returns, arguments) in specs.items():
        function = getattr(library, name)
        function.restype, function.argtypes = returns, arguments
    need(library.archive_version_number() == 3007002, "NATIVE_VERSION")
    return library, {"bytes": len(data), "sha256": sha(data), "versionNumber": 3007002,
                     "locationConcordant": True, "versionConcordant": True,
                     "originalBinaryEquivalenceClaimed": False}

def native_ar(file, identity, raw_rows, names, deadline):
    library, library_identity = native_library(deadline)
    handle = None
    descriptor = None
    first = None
    rows = []
    format_class = None
    closed = {"nativeHandleClosed": False, "fileDescriptorClosed": False}
    try:
        descriptor = os.open(file, os.O_RDONLY | os.O_NOFOLLOW)
        item = os.fstat(descriptor)
        need((item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns) == identity, "ASSET_REJECTED")
        handle = library.archive_read_new()
        need(bool(handle), "NATIVE_ALLOCATION")
        need(library.archive_read_support_format_ar(handle) == 0
             and library.archive_read_support_filter_none(handle) == 0, "NATIVE_REGISTRATION")
        need(library.archive_read_open_fd(handle, descriptor, 65536) == 0, "NATIVE_OPEN")
        for index, raw in enumerate(raw_rows):
            bounded(deadline)
            pointer = ctypes.c_void_p()
            status = library.archive_read_next_header(handle, ctypes.byref(pointer))
            need(status == 0 and bool(pointer.value), "NATIVE_HEADER")
            code = library.archive_format(handle)
            mapping = {0x70000: "AR", 0x70001: "AR_GNU", 0x70002: "AR_BSD"}
            need(code in mapping, "NATIVE_FORMAT")
            need(format_class is None or format_class == mapping[code], "NATIVE_FORMAT")
            format_class = mapping[code]
            name = library.archive_entry_pathname_utf8(pointer)
            need(name is not None and len(name) <= 16, "NATIVE_NAME")
            role, compression = ar_role(name)
            mode = int(library.archive_entry_mode(pointer))
            filetype = int(library.archive_entry_filetype(pointer))
            size = int(library.archive_entry_size(pointer))
            hard = library.archive_entry_hardlink_utf8(pointer) is not None
            symbolic = library.archive_entry_symlink_utf8(pointer) is not None
            need(0 <= mode <= 0xffffffff and 0 <= filetype <= 0xffffffff and 0 <= size <= identity[2], "NATIVE_NUMERIC")
            accepted = filetype in (stat.S_IFREG, stat.S_IFDIR, stat.S_IFLNK) or hard
            rows.append({"ordinal": index + 1, "role": role, "compression": compression, "mode": mode,
                         "filetype": filetype, "size": size, "hardlinkPresent": hard, "symlinkPresent": symbolic,
                         "nameConcordant": name == names[index], "sizeConcordant": size == raw["size"],
                         "modeConcordant": mode == raw["rawMode"], "filetypeEqualsMaskedMode": filetype == stat.S_IFMT(mode),
                         "originalKindGuardResult": "ACCEPTS_KIND_ONLY" if accepted else "REJECTS_SPECIAL_ARCHIVE_ENTRY"})
            need(library.archive_read_data_skip(handle) == 0, "NATIVE_SKIP")
        pointer = ctypes.c_void_p()
        need(library.archive_read_next_header(handle, ctypes.byref(pointer)) == 1, "NATIVE_COUNT")
        item = os.fstat(descriptor)
        need((item.st_dev, item.st_ino, item.st_size, item.st_mtime_ns) == identity, "ASSET_REJECTED")
        bounded(deadline)
    except BaseException as error:
        first = error
        remember(closed_failure(PHASES[3], "NATIVE_HEADERS", error_code(error)))
    finally:
        # A parent-readable record precedes either potentially blocking native close.
        if handle:
            try:
                closed["nativeHandleClosed"] = library.archive_read_free(handle) == 0
                if not closed["nativeHandleClosed"] and first is None:
                    first = Rejected("CLEANUP_FAILED")
                    remember(closed_failure(PHASES[3], "NATIVE_HEADERS", "CLEANUP_FAILED"))
            except BaseException as error:
                if first is None:
                    first = error
                    remember(closed_failure(PHASES[3], "NATIVE_HEADERS", error_code(error)))
        else:
            closed["nativeHandleClosed"] = True
        if descriptor is not None:
            try:
                os.close(descriptor)
                closed["fileDescriptorClosed"] = True
            except BaseException as error:
                if first is None:
                    first = error
                    remember(closed_failure(PHASES[3], "NATIVE_HEADERS", error_code(error)))
        else:
            closed["fileDescriptorClosed"] = True
    if first is not None:
        raise first
    bounded(deadline)
    return rows, library_identity, format_class, closed

def debian_phase(started, deadline):
    input_value = R["debian"]["input"]
    asset = input_value["asset"]
    release_expected = input_value["release"]
    predecessor = input_value["predecessor"]
    progress(PHASES[3], "METADATA")
    metadata_deadline = min(started + 30, deadline - 150)
    with absolute(metadata_deadline):
        release = api("releases/" + str(asset["releaseId"]), metadata_deadline)
        need(release["id"] == asset["releaseId"] and release["tag_name"] == asset["tag"]
             and release["published_at"] == release_expected["publishedAt"]
             and release["draft"] is False and release["prerelease"] is False
             and len(release["assets"]) == release_expected["assetCount"], "ASSET_REJECTED")
        listed = [value for value in release["assets"] if value["id"] == asset["id"]]
        need(len(listed) == 1, "ASSET_REJECTED")
        metadata = api("releases/assets/" + str(asset["id"]), metadata_deadline)
        for value in (listed[0], metadata):
            need(value["id"] == asset["id"] and value["name"] == asset["name"] and value["size"] == asset["bytes"]
                 and value.get("digest") == "sha256:" + asset["sha256"] and value["state"] == "uploaded"
                 and value["browser_download_url"] == asset["url"], "ASSET_REJECTED")
        ref = api("git/ref/tags/" + release_expected["tag"], metadata_deadline)
        need(ref["ref"] == "refs/tags/" + release_expected["tag"] and ref["object"]["type"] == "tag"
             and ref["object"]["sha"] == release_expected["annotatedTag"], "ASSET_REJECTED")
        tag = api("git/tags/" + release_expected["annotatedTag"], metadata_deadline)
        need(tag["sha"] == release_expected["annotatedTag"] and tag["tag"] == release_expected["tag"]
             and tag["object"]["type"] == "commit" and tag["object"]["sha"] == predecessor["source"], "ASSET_REJECTED")
        commit = api("git/commits/" + predecessor["source"], metadata_deadline)
        need(commit["tree"]["sha"] == predecessor["tree"], "ASSET_REJECTED")
    progress(PHASES[3], "DOWNLOAD")
    file = HERE / "private" / "debian" / "input.deb"
    identity = acquire("releases/assets/" + str(asset["id"]), "release", asset, file, min(now() + 120, deadline - 30))
    progress(PHASES[3], "RAW_AR")
    header_deadline = min(now() + 30, deadline)
    with absolute(header_deadline):
        raw_rows, names, unsupported = raw_ar(file, identity, header_deadline)
        native_rows, library_identity, format_class = [], None, None
        native_cleanup = {"nativeHandleClosed": True, "fileDescriptorClosed": True}
        outcome, reason = "INCONCLUSIVE", "UNSUPPORTED_AR_NAMING" if unsupported else "NONCANONICAL_POPULATION"
        if not unsupported:
            progress(PHASES[3], "NATIVE_HEADERS")
            native_rows, library_identity, format_class, native_cleanup = native_ar(
                file, identity, raw_rows, names, header_deadline)
            expected_population = sorted(row["role"] for row in raw_rows) == ["CONTROL", "DATA", "DEBIAN_BINARY"]
            concordant = all(row["paddingConcordant"] for row in raw_rows) and all(
                row["nameConcordant"] and row["sizeConcordant"] and row["modeConcordant"]
                and row["filetypeEqualsMaskedMode"] for row in native_rows)
            zero_type = any(raw["rawTypeBits"] == 0 and native["filetype"] == 0
                            and not native["hardlinkPresent"] and not native["symlinkPresent"]
                            for raw, native in zip(raw_rows, native_rows))
            if expected_population and concordant and zero_type:
                outcome, reason = "MATCHES_ZERO_TYPE_MECHANISM", "CONCORDANT_PERMISSION_ONLY_MODE"
            elif expected_population and concordant:
                outcome, reason = "DOES_NOT_MATCH_ZERO_TYPE_MECHANISM", "CONCORDANT_OTHER_MODE"
            elif expected_population:
                outcome, reason = "INCONCLUSIVE", "RAW_NATIVE_DISAGREEMENT"
        bounded(header_deadline)
        return {"format": 1, "phase": PHASES[3], "status": "PASS",
                "asset": {"id": asset["id"], "releaseId": asset["releaseId"], "bytes": asset["bytes"], "sha256": asset["sha256"]},
                "library": library_identity, "formatClass": format_class,
                "rawCount": len(raw_rows), "nativeCount": len(native_rows), "rawMembers": raw_rows, "nativeMembers": native_rows,
                "outcome": outcome, "reason": reason, "observationComplete": True, "unsupportedStructure": unsupported,
                "fullAssetAuthenticated": True, "rawFramingValidated": True, "cleanup": native_cleanup,
                "memberNamesPublished": False, "membersExtracted": False, "assetsExecuted": False,
                "originalFailureChanged": False, "typeNormalizationApplied": False, "newQualificationDeclared": False}


def process_row(pid):
    text = Path("/proc/" + str(pid) + "/stat").read_text(encoding="ascii")
    suffix = text[text.rfind(")") + 2:].split()
    return {"pid": pid, "state": suffix[0], "ppid": int(suffix[1]), "pgid": int(suffix[2]),
            "session": int(suffix[3]), "start": int(suffix[19])}

def group_alive(pgid):
    try:
        os.killpg(pgid, 0)
        return True
    except ProcessLookupError:
        return False

def stop_group(entry, deadline, process=None):
    bounded(deadline)
    if not group_alive(entry["pgid"]):
        if process is not None:
            process.wait(timeout=max(0.001, deadline - now()))
        return True
    try:
        observed = process_row(entry["pid"])
        need(observed["start"] == entry["start"] and observed["pgid"] == entry["pgid"]
             and observed["session"] == entry["pgid"], "CLEANUP_FAILED")
    except FileNotFoundError:
        # No unauthenticated signal is sent to a potentially reused leader-less group.
        need(not group_alive(entry["pgid"]), "CLEANUP_FAILED")
        return True
    os.killpg(entry["pgid"], signal.SIGTERM)
    until = min(deadline - 0.5, now() + 0.5)
    while now() < until:
        if process is not None and process.poll() is not None:
            break
        if not group_alive(entry["pgid"]):
            break
        time.sleep(0.02)
    if group_alive(entry["pgid"]):
        os.killpg(entry["pgid"], signal.SIGKILL)
    if process is not None:
        process.wait(timeout=max(0.001, deadline - now()))
    while group_alive(entry["pgid"]) and now() < deadline:
        time.sleep(0.02)
    need(not group_alive(entry["pgid"]), "CLEANUP_FAILED")
    return True

def cache_registry():
    try:
        value = strict(read_owned("reader-caches.json", 16384))
    except FileNotFoundError:
        return {}
    exact(value, ("format", "identity", "planSha256", "entries"))
    need(value["format"] == 1 and value["identity"] == ids() and value["planSha256"] == OWNER["planSha256"]
         and type(value["entries"]) is list and len(value["entries"]) <= 2, "CLEANUP_FAILED")
    result = {}
    for entry in value["entries"]:
        exact(entry, ("name", "device", "inode"))
        name = entry["name"]
        need(type(name) is str and re.fullmatch(r"cache-[A-Za-z0-9]{6}", name) and name not in result
             and type(entry["device"]) is int and entry["device"] >= 0
             and type(entry["inode"]) is int and entry["inode"] > 0, "CLEANUP_FAILED")
        result[name] = entry
    return result

def private_inventory(file, deadline):
    need(file.parent == HERE / "private" and file.name in ("admission", "reader", "b9", "debian"), "CLEANUP_FAILED")
    rows = []
    def add(path, directory, mode=None, maximum=None, cache=False):
        bounded(deadline)
        item = path.lstat()
        need(path.resolve(strict=True) == path and item.st_uid == os.geteuid() and not stat.S_ISLNK(item.st_mode),
             "CLEANUP_FAILED")
        permission = stat.S_IMODE(item.st_mode)
        if directory:
            need(stat.S_ISDIR(item.st_mode) and permission in ((0o700, 0o755) if cache else (0o700,)), "CLEANUP_FAILED")
        else:
            need(stat.S_ISREG(item.st_mode) and item.st_nlink == 1
                 and (permission & ~0o666 == 0 and permission & 0o600 == 0o600 if cache else permission == mode)
                 and (maximum is None or item.st_size <= maximum), "CLEANUP_FAILED")
        need(len(rows) < 32768, "CLEANUP_FAILED")
        rows.append((path, directory, item.st_dev, item.st_ino, item.st_mode))
        return item
    def logs(path):
        add(path, True, cache=True)
        children = list(path.iterdir())
        need(len(children) <= 1, "CLEANUP_FAILED")
        for child in children:
            need(re.fullmatch(r"run-log-[1-9][0-9]{0,19}-[0-9]{1,20}\.zip", child.name) is not None, "CLEANUP_FAILED")
            add(child, False, cache=True)
    add(file, True)
    names = {item.name for item in file.iterdir()}
    if file.name == "reader":
        registry = cache_registry()
        need(names <= set(registry), "CLEANUP_FAILED")
        for name in names:
            path = file / name
            item = add(path, True)
            need(item.st_dev == registry[name]["device"] and item.st_ino == registry[name]["inode"], "CLEANUP_FAILED")
            children = {item.name for item in path.iterdir()}
            need(children <= {"gh"}, "CLEANUP_FAILED")
            if "gh" in children:
                need(stat.S_ISDIR((path / "gh").lstat().st_mode), "CLEANUP_FAILED")
                logs(path / "gh")
    else:
        fixed = {"admission": {}, "b9": {"input.zip": 14346918}, "debian": {"input.deb": 294917192}}[file.name]
        need(names <= set(fixed), "CLEANUP_FAILED")
        for name in names:
            add(file / name, False, mode=0o600, maximum=fixed[name])
    return list(reversed(rows))

def remove_private(file, deadline):
    rows = private_inventory(file, deadline)
    for path, directory, device, inode, mode in rows:
        bounded(deadline)
        item = path.lstat()
        need((item.st_dev, item.st_ino, item.st_mode) == (device, inode, mode), "CLEANUP_FAILED")
        if directory:
            path.rmdir()
        else:
            need(item.st_nlink == 1, "CLEANUP_FAILED")
            path.unlink()

def settle_usage(persist=True):
    value = usage()
    if value["inflight"] is not None:
        entry = value["inflight"]
        need(set(entry) == {"kind", "maximum"} and entry["kind"] in ("PYTHON_METADATA", "READER_METADATA")
             and type(entry["maximum"]) is int and 0 <= entry["maximum"] <= 4194304, "STATE_REJECTED")
        value["bytes"] += entry["maximum"]
        value["inflight"] = None
        need(value["bytes"] <= 16777216, "STATE_REJECTED")
        if persist:
            write_owned("usage.json", value)
    return value

def closed_failure(phase, operation, code):
    need(phase in PHASES and operation in OPERATIONS and code in ERRORS, "SCHEMA_REJECTED")
    return {"phase": phase, "operation": operation, "code": code}

def primary_record(phase):
    name = "phase-primary-" + str(PHASES.index(phase)) + ".json"
    try:
        value = strict(read_owned(name, 16384))
    except FileNotFoundError:
        return None
    exact(value, ("format", "identity", "planSha256", "phase", "firstFailure", "readerFailure"))
    need(value["format"] == 1 and value["identity"] == ids() and OWNER is not None
         and value["planSha256"] == OWNER["planSha256"] and value["phase"] == phase, "STATE_REJECTED")
    need(check_failure(value["firstFailure"])["phase"] == phase, "STATE_REJECTED")
    if value["readerFailure"] is not None:
        need(phase == PHASES[1], "STATE_REJECTED")
        detail = check_reader_failure(value["readerFailure"])
        need(detail["status"] in ("ASSERTION_REJECTED", "COMMAND_FAILED", "DEADLINE_EXCEEDED", "CLEANUP_FAILED"),
             "STATE_REJECTED")
        code = detail["status"] if detail["status"] in ("DEADLINE_EXCEEDED", "CLEANUP_FAILED") else "COMMAND_FAILED"
        need(value["firstFailure"] == closed_failure(phase, "READER", code), "STATE_REJECTED")
    return value

def remember(value):
    phase = check_failure(value)["phase"]
    need(phase in PHASES, "STATE_REJECTED")
    PRIMARIES.setdefault(phase, value)
    try:
        previous = primary_record(phase)
        if previous is not None:
            PRIMARIES[phase] = previous["firstFailure"]
        else:
            name = "phase-primary-" + str(PHASES.index(phase)) + ".json"
            value = {"format": 1, "identity": ids(), "planSha256": OWNER["planSha256"], "phase": phase,
                     "firstFailure": PRIMARIES[phase], "readerFailure": None}
            descriptor = os.open(HERE / name, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
            with os.fdopen(descriptor, "wb") as stream:
                stream.write(encoded(value))
                stream.flush()
    except BaseException:
        # The captured cause stays in memory; a partial record is never overwritten.
        pass
    return PRIMARIES[phase]

def recover_primary(phase=None, rejected=None):
    first = None
    for item in (PHASES if phase is None else (phase,)):
        try:
            record = primary_record(item)
        except BaseException:
            if rejected is None:
                raise
            rejected.append(item)
            continue
        if record is not None:
            PRIMARIES[item] = record["firstFailure"]
        if first is None and item in PRIMARIES:
            first = PRIMARIES[item]
    return first

def worker_gate(plan_sha, phase):
    # Before registration the child cannot start network work or fork another program.
    context = strict(read_owned("phase-context.json", 16384))
    need(context["phase"] == phase and context["parent"] == os.getppid(), "STATE_REJECTED")
    libc = ctypes.CDLL(None)
    libc.prctl.argtypes = [ctypes.c_int, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_ulong, ctypes.c_ulong]
    libc.prctl.restype = ctypes.c_int
    need(libc.prctl(1, signal.SIGKILL, 0, 0, 0) == 0 and os.getppid() == context["parent"], "STATE_REJECTED")
    while True:
        need(os.getppid() == context["parent"] and now() < context["workDeadline"], "STATE_REJECTED")
        journal = strict(read_owned("processes.json", 16384))
        matches = [item for item in journal if item["pid"] == os.getpid()]
        if matches:
            actual = process_row(os.getpid())
            need(len(matches) == 1 and matches[0]["start"] == actual["start"]
                 and actual["pgid"] == os.getpid() and actual["session"] == os.getpid(), "STATE_REJECTED")
            break
        time.sleep(0.01)
    own(plan_sha)
    return context

def worker(plan_sha, phase):
    context = worker_gate(plan_sha, phase)
    first = None
    result = None
    try:
        with absolute(context["workDeadline"]):
            if phase == PHASES[1]:
                os.chdir(HERE / "private" / "reader")
                os.execvpe("bun", ["bun", "--no-install", str(HERE / "reader.mjs")], os.environ.copy())
            elif phase == PHASES[0]:
                result = admission(context["workDeadline"])
            elif phase == PHASES[2]:
                result = b9_phase(context["started"], context["deadline"])
            elif phase == PHASES[3]:
                result = debian_phase(context["started"], context["deadline"])
            else:
                raise Rejected("STATE_REJECTED")
    except BaseException as error:
        first = remember(closed_failure(phase, CURRENT if CURRENT in OPERATIONS else "BOOTSTRAP", error_code(error)))
    try:
        write_owned("phase-result.json", {"phase": phase, "result": result, "firstFailure": first})
    except BaseException:
        pass
    return 1 if first else 0

def watch(plan_sha, phase, started, deadline, work_deadline):
    context = {"phase": phase, "started": started, "deadline": deadline, "workDeadline": work_deadline,
               "parent": os.getpid()}
    write_owned("phase-context.json", context)
    if phase == PHASES[1]:
        write_owned("reader-context.json", {"maximumWorkSeconds": max(0, work_deadline - started)})
    for name in ("phase-result.json", "phase-progress.json", "reader-progress.json", "reader-result.json"):
        file = HERE / name
        if file.exists():
            regular(file)
            file.unlink()
    progress(phase, "BOOTSTRAP")
    process = None
    entry = None
    primary = None
    streams = {"stdoutBytes": 0, "stderrBytes": 0}
    clean = False
    reader_observation = None
    phase_observation = None
    operation = "BOOTSTRAP"
    try:
        bounded(work_deadline)
        process = subprocess.Popen([sys.executable, "-I", "-B", str(HERE / "controller.py"), "child", phase, plan_sha],
                                   stdin=subprocess.DEVNULL, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                   start_new_session=True)
        actual = process_row(process.pid)
        entry = {"pid": actual["pid"], "pgid": actual["pgid"], "start": actual["start"], "phase": phase}
        need(entry["pgid"] == process.pid and actual["session"] == process.pid, "STATE_REJECTED")
        write_owned("processes.json", [entry])
        with selectors.DefaultSelector() as selector:
            for name, stream in (("stdoutBytes", process.stdout), ("stderrBytes", process.stderr)):
                os.set_blocking(stream.fileno(), False)
                selector.register(stream, selectors.EVENT_READ, name)
            while selector.get_map() or process.poll() is None:
                bounded(deadline - 1)
                enforce = work_deadline
                if phase == PHASES[1] and (HERE / "reader-progress.json").exists():
                    value = strict(read_owned("reader-progress.json", 65536))
                    active = value.get("active")
                    if active is not None:
                        need(type(active) is dict and active.get("substep") in R["reader"]["substeps"]
                             and type(active.get("startElapsedSeconds")) in (int, float)
                             and math.isfinite(active["startElapsedSeconds"]) and active["startElapsedSeconds"] >= 0
                             and type(active.get("maximumSeconds")) in (int, float)
                             and 0 < active["maximumSeconds"] <= 90, "STATE_REJECTED")
                        # The phase origin precedes the Bun origin. This can only shorten
                        # its command allowance; termination/wait are inside that allowance.
                        enforce = min(enforce, started + active["startElapsedSeconds"] + active["maximumSeconds"] - 2)
                    reader_observation = value
                if (HERE / "phase-progress.json").exists():
                    value = strict(read_owned("phase-progress.json", 16384))
                    need(value.get("phase") == phase and value.get("operation") in OPERATIONS, "STATE_REJECTED")
                    operation = value["operation"]
                if now() >= enforce:
                    primary = closed_failure(phase, "READER" if phase == PHASES[1] else operation, "DEADLINE_EXCEEDED")
                    break
                for key, _mask in selector.select(min(0.025, max(0.001, enforce - now()))):
                    chunk = os.read(key.fileobj.fileno(), 65536)
                    if not chunk:
                        selector.unregister(key.fileobj)
                        continue
                    streams[key.data] += len(chunk)
                    need(streams[key.data] <= 1048576, "STATE_REJECTED")
                if process.poll() is not None and not selector.get_map():
                    break
        if primary is None:
            if phase == PHASES[1]:
                if (HERE / "reader-result.json").exists():
                    reader_observation = {"report": strict(read_owned("reader-result.json", 65536))}
                need(reader_observation is not None, "STATE_REJECTED")
                if process.returncode != 0:
                    primary = closed_failure(phase, "READER", "COMMAND_FAILED")
            else:
                value = strict(read_owned("phase-result.json", 262144))
                need(value.get("phase") == phase and set(value) == {"phase", "result", "firstFailure"}, "STATE_REJECTED")
                phase_observation = value["result"]
                if value["firstFailure"] is not None:
                    primary = check_failure(value["firstFailure"])
                elif process.returncode != 0:
                    primary = closed_failure(phase, operation, "COMMAND_FAILED")
    except BaseException as error:
        if primary is None:
            primary = closed_failure(phase, "READER" if phase == PHASES[1] else operation, error_code(error))
    finally:
        try:
            primary = recover_primary(phase) or primary
        except BaseException as error:
            primary = primary or closed_failure(phase, "PROCESS_CLEANUP", error_code(error))
        if primary is not None:
            primary = remember(primary)
        try:
            if process is not None and entry is not None:
                stop_group(entry, min(deadline - 0.5, now() + 2), process)
            elif process is not None:
                process.kill()
                process.wait(timeout=max(0.001, min(1, deadline - now())))
            clean = True
        except BaseException as error:
            clean = False
            primary = primary or closed_failure(phase, "PROCESS_CLEANUP", error_code(error))
            primary = remember(primary)
        for stream in (getattr(process, "stdout", None), getattr(process, "stderr", None)):
            if stream is not None:
                try:
                    stream.close()
                except BaseException as error:
                    clean = False
                    primary = remember(primary or closed_failure(phase, "PROCESS_CLEANUP", error_code(error)))
        if clean:
            try:
                write_owned("processes.json", [])
                with absolute(deadline):
                    private = HERE / "private" / ("reader" if phase == PHASES[1] else "b9" if phase == PHASES[2]
                                                 else "debian" if phase == PHASES[3] else "admission")
                    if private.exists() or private.is_symlink():
                        remove_private(private, deadline)
                    settle_usage()
                    bounded(deadline)
            except BaseException as error:
                clean = False
                primary = remember(primary or closed_failure(phase, "PROCESS_CLEANUP", error_code(error)))
        if now() >= deadline:
            clean = False
            primary = remember(primary or closed_failure(phase, "PROCESS_CLEANUP", "DEADLINE_EXCEEDED"))
        if phase == PHASES[1]:
            try:
                record = primary_record(phase)
                if record is not None and record["readerFailure"] is not None:
                    if reader_observation is None:
                        reader_observation = {"report": reader_default()}
                    reader_observation["report"]["firstFailure"] = record["readerFailure"]
                    reader_observation["report"]["status"] = record["readerFailure"]["status"]
            except BaseException as error:
                primary = remember(primary or closed_failure(phase, "READER", error_code(error)))
                clean = False
    return {"phase": phase, "status": "FAIL" if primary else "PASS", "firstFailure": primary,
            "privateCleanupVerified": clean, "childTerminationVerified": clean,
            "durationMs": min(1080000, max(0, int((now() - started) * 1000))),
            "result": phase_observation, "reader": reader_observation}


def exact(value, keys):
    need(type(value) is dict and set(value) == set(keys), "SCHEMA_REJECTED")
    return value

def boolean(value):
    need(type(value) is bool, "SCHEMA_REJECTED")
    return value

def integer(value, maximum=1080000):
    need(type(value) is int and 0 <= value <= maximum, "SCHEMA_REJECTED")
    return value

def enum(value, allowed):
    need(value in allowed and (value is None or type(value) is str), "SCHEMA_REJECTED")
    return value

def check_failure(value):
    exact(value, ("phase", "operation", "code"))
    enum(value["phase"], (*PHASES, "INDEPENDENT_FINALIZATION"))
    enum(value["operation"], OPERATIONS)
    enum(value["code"], ERRORS)
    return dict(value)

def check_reader_failure(value):
    if value is None:
        return None
    exact(value, ("request", "substep", "status", "errorKind", "exitCode", "signal"))
    enum(value["request"], (None, "B5-B7", "B8"))
    enum(value["substep"], R["reader"]["substeps"])
    enum(value["status"], R["reader"]["enums"]["status"])
    enum(value["errorKind"], R["reader"]["enums"]["errorKind"])
    if value["exitCode"] is not None:
        integer(value["exitCode"], 255)
    enum(value["signal"], R["reader"]["enums"]["signal"])
    return dict(value)

def check_command(value):
    exact(value, ("exitCode", "signal", "stdoutBytes", "stderrBytes", "durationMs"))
    if value["exitCode"] is not None:
        integer(value["exitCode"], 255)
    enum(value["signal"], R["reader"]["enums"]["signal"])
    integer(value["stdoutBytes"], 67108864)
    integer(value["stderrBytes"], 67108864)
    integer(value["durationMs"], 600000)
    return dict(value)

def reader_default():
    return {"format": 1, "phase": PHASES[1], "status": "NOT_REACHED",
            "canonical": R["reader"]["config"]["canonical"], "requests": [], "firstFailure": None,
            "testsRerun": False, "rawLogsRetained": False, "privateValuesAndDigestsRetained": False,
            "originalFailureChanged": False, "productQualificationDeclared": False}

def project_reader(item):
    default = reader_default()
    if item is None or item.get("reader") is None:
        if item is not None and item.get("firstFailure"):
            default["status"] = "DEADLINE_EXCEEDED" if item["firstFailure"]["code"] == "DEADLINE_EXCEEDED" else "ASSERTION_REJECTED"
        return default
    value = item["reader"].get("report")
    exact(value, default.keys())
    need(value["format"] == 1 and value["phase"] == PHASES[1] and value["canonical"] == default["canonical"],
         "SCHEMA_REJECTED")
    enum(value["status"], R["reader"]["enums"]["status"])
    for flag in ("testsRerun", "rawLogsRetained", "privateValuesAndDigestsRetained",
                 "originalFailureChanged", "productQualificationDeclared"):
        need(value[flag] is False, "SCHEMA_REJECTED")
    need(type(value["requests"]) is list and len(value["requests"]) <= 2, "SCHEMA_REJECTED")
    projected = []
    for index, row in enumerate(value["requests"]):
        selection = R["reader"]["config"]["requests"][index]
        input_value = R["reader"]["config"]["runs"][index]
        exact(row, ("request", "runId", "attempt", "jobId", "product", "productTree", "qualification", "qualificationTree",
                    "originalConclusion", "status", "firstFailure", "steps", "commands", "lastCommand", "applicable",
                    "verdict", "privateCache", "concordance"))
        for key, expected in (("request", selection["id"]), ("runId", input_value["runId"]), ("attempt", input_value["attempt"]),
                              ("jobId", input_value["jobId"]), ("product", selection["product"]),
                              ("productTree", selection["productTree"]), ("qualification", selection["qualification"]),
                              ("qualificationTree", selection["tree"]), ("originalConclusion", input_value["conclusion"])):
            need(row[key] == expected, "SCHEMA_REJECTED")
        enum(row["status"], R["reader"]["enums"]["status"])
        check_reader_failure(row["firstFailure"])
        need(type(row["steps"]) is list and len(row["steps"]) <= 64 and type(row["commands"]) is list
             and len(row["commands"]) <= 64, "SCHEMA_REJECTED")
        for step in row["steps"]:
            need(type(step) is dict and set(step) in ({"substep", "status", "durationMs"},
                                                     {"substep", "status", "durationMs", "errorKind"}), "SCHEMA_REJECTED")
            enum(step["substep"], R["reader"]["substeps"])
            enum(step["status"], R["reader"]["enums"]["status"])
            integer(step["durationMs"], 600000)
            if "errorKind" in step:
                enum(step["errorKind"], R["reader"]["enums"]["errorKind"])
        for command in row["commands"]:
            exact(command, ("substep", "exitCode", "signal", "stdoutBytes", "stderrBytes", "durationMs"))
            enum(command["substep"], R["reader"]["substeps"])
            check_command({key: value for key, value in command.items() if key != "substep"})
        if row["lastCommand"] is not None:
            check_command(row["lastCommand"])
        need(row["applicable"] is None or type(row["applicable"]) is bool, "SCHEMA_REJECTED")
        enum(row["verdict"], R["reader"]["enums"]["canonicalVerdict"])
        exact(row["privateCache"], ("created", "removed"))
        boolean(row["privateCache"]["created"])
        boolean(row["privateCache"]["removed"])
        exact(row["concordance"], ("source", "currentConfig", "historicalConfig"))
        for flag in row["concordance"].values():
            boolean(flag)
        projected.append(row)
    result = {**default, "status": value["status"], "requests": projected,
              "firstFailure": check_reader_failure(value["firstFailure"])}
    if item["firstFailure"] is not None and result["firstFailure"] is None:
        progress_value = item["reader"]
        substep = progress_value.get("substep", "REPORT_FINALIZATION")
        request = progress_value.get("request")
        if substep not in R["reader"]["substeps"]:
            substep = "REPORT_FINALIZATION"
        if request not in ("B5-B7", "B8"):
            request = None
        late = {"request": request, "substep": substep,
                "status": "DEADLINE_EXCEEDED" if item["firstFailure"]["code"] == "DEADLINE_EXCEEDED" else "ASSERTION_REJECTED",
                "errorKind": "ETIMEDOUT" if item["firstFailure"]["code"] == "DEADLINE_EXCEEDED" else "OTHER",
                "exitCode": None, "signal": None}
        result["firstFailure"] = check_reader_failure(late)
        result["status"] = late["status"]
    need(result["status"] != "PASS" or item["status"] == "PASS" and len(projected) == 2
         and all(row["status"] == "PASS" for row in projected), "SCHEMA_REJECTED")
    return result

def check_b9(value):
    exact(value, ("format", "phase", "status", "source", "artifact", "member", "selectedMemberCrcValidated",
                  "rawMemberHashesComputed", "originalPhase", "classification", "rawMessageOmitted",
                  "originalFailureChanged", "causeEstablished", "productCorrectionEstablished", "newQualificationDeclared"))
    member = R["b9"]["member"]
    need(value["format"] == 1 and value["phase"] == PHASES[2] and value["status"] == "PASS"
         and value["source"] == R["b9"]["source"] and value["artifact"] == R["b9"]["input"]["artifact"]
         and value["member"] == {"path": member["path"], "bytes": member["expectedExpandedBytes"],
                                "compressedBytes": member["expectedCompressedBytes"], "method": member["method"]}
         and value["originalPhase"] == member["expectedPhase"], "SCHEMA_REJECTED")
    for flag in ("selectedMemberCrcValidated", "rawMessageOmitted"):
        need(value[flag] is True, "SCHEMA_REJECTED")
    for flag in ("rawMemberHashesComputed", "originalFailureChanged", "productCorrectionEstablished", "newQualificationDeclared"):
        need(value[flag] is False, "SCHEMA_REJECTED")
    classification = exact(value["classification"], ("code", "scan", "graphKind", "graph"))
    enum(classification["code"], [item["code"] for item in R["b9"]["rules"]] + ["UNCLASSIFIED_MESSAGE_OMITTED"])
    enum(classification["scan"], [None, *R["b9"]["graphs"]["scan"]])
    enum(classification["graphKind"], (None, "file", "package"))
    enum(classification["graph"], [None, *R["b9"]["graphs"]["file"], *R["b9"]["graphs"]["package"]])
    need(value["causeEstablished"] is (classification["code"] != "UNCLASSIFIED_MESSAGE_OMITTED"), "SCHEMA_REJECTED")
    return value

def check_debian(value):
    exact(value, ("format", "phase", "status", "asset", "library", "formatClass", "rawCount", "nativeCount",
                  "rawMembers", "nativeMembers", "outcome", "reason", "observationComplete", "unsupportedStructure",
                  "fullAssetAuthenticated", "rawFramingValidated", "cleanup", "memberNamesPublished", "membersExtracted",
                  "assetsExecuted", "originalFailureChanged", "typeNormalizationApplied", "newQualificationDeclared"))
    asset = R["debian"]["input"]["asset"]
    need(value["format"] == 1 and value["phase"] == PHASES[3] and value["status"] == "PASS"
         and value["asset"] == {key: asset[key] for key in ("id", "releaseId", "bytes", "sha256")}, "SCHEMA_REJECTED")
    if value["library"] is not None:
        library = exact(value["library"], ("bytes", "sha256", "versionNumber", "locationConcordant",
                                           "versionConcordant", "originalBinaryEquivalenceClaimed"))
        integer(library["bytes"], 16777216)
        need(type(library["sha256"]) is str and re.fullmatch(r"[0-9a-f]{64}", library["sha256"])
             and library["versionNumber"] == 3007002 and library["locationConcordant"] is True
             and library["versionConcordant"] is True and library["originalBinaryEquivalenceClaimed"] is False, "SCHEMA_REJECTED")
    enum(value["formatClass"], [None, *R["debian"]["formatClasses"]])
    integer(value["rawCount"], 16)
    integer(value["nativeCount"], 16)
    need(type(value["rawMembers"]) is list and len(value["rawMembers"]) == value["rawCount"]
         and type(value["nativeMembers"]) is list and len(value["nativeMembers"]) == value["nativeCount"], "SCHEMA_REJECTED")
    for index, row in enumerate(value["rawMembers"]):
        exact(row, ("ordinal", "role", "compression", "headerOffset", "dataOffset", "size", "nextHeaderOffset",
                    "rawMode", "rawTypeBits", "paddingConcordant"))
        need(row["ordinal"] == index + 1, "SCHEMA_REJECTED")
        enum(row["role"], R["debian"]["roles"])
        enum(row["compression"], R["debian"]["compressions"])
        for field in ("headerOffset", "dataOffset", "size", "nextHeaderOffset"):
            integer(row[field], asset["bytes"])
        integer(row["rawMode"], 0xffffffff)
        integer(row["rawTypeBits"], 0xffffffff)
        boolean(row["paddingConcordant"])
    for index, row in enumerate(value["nativeMembers"]):
        exact(row, ("ordinal", "role", "compression", "mode", "filetype", "size", "hardlinkPresent", "symlinkPresent",
                    "nameConcordant", "sizeConcordant", "modeConcordant", "filetypeEqualsMaskedMode", "originalKindGuardResult"))
        need(row["ordinal"] == index + 1, "SCHEMA_REJECTED")
        enum(row["role"], R["debian"]["roles"])
        enum(row["compression"], R["debian"]["compressions"])
        integer(row["mode"], 0xffffffff)
        integer(row["filetype"], 0xffffffff)
        integer(row["size"], asset["bytes"])
        for field in ("hardlinkPresent", "symlinkPresent", "nameConcordant", "sizeConcordant",
                      "modeConcordant", "filetypeEqualsMaskedMode"):
            boolean(row[field])
        enum(row["originalKindGuardResult"], R["debian"]["guardResults"])
    enum(value["outcome"], R["debian"]["outcomes"])
    enum(value["reason"], ("UNSUPPORTED_AR_NAMING", "NONCANONICAL_POPULATION", "CONCORDANT_PERMISSION_ONLY_MODE",
                           "CONCORDANT_OTHER_MODE", "RAW_NATIVE_DISAGREEMENT"))
    boolean(value["unsupportedStructure"])
    for flag in ("observationComplete", "fullAssetAuthenticated", "rawFramingValidated"):
        need(value[flag] is True, "SCHEMA_REJECTED")
    for flag in ("memberNamesPublished", "membersExtracted", "assetsExecuted", "originalFailureChanged",
                 "typeNormalizationApplied", "newQualificationDeclared"):
        need(value[flag] is False, "SCHEMA_REJECTED")
    exact(value["cleanup"], ("nativeHandleClosed", "fileDescriptorClosed"))
    need(all(type(flag) is bool and flag for flag in value["cleanup"].values()), "SCHEMA_REJECTED")
    return value

def public_observation(phase, item, validator):
    return {"format": 1, "phase": phase, "status": item["status"] if item is not None else "NOT_REACHED",
            "firstFailure": check_failure(item["firstFailure"]) if item is not None and item["firstFailure"] else None,
            "observation": validator(item["result"]) if item is not None and item["result"] is not None else None,
            "privateCleanupVerified": item["privateCleanupVerified"] if item is not None else None,
            "newQualificationDeclared": False}

def run_main(plan_sha):
    first = None
    state = None
    phase = PHASES[0]
    try:
        owner = own(plan_sha)
        with absolute(owner["workDeadline"]):
            state = {"format": 1, "identity": ids(), "firstFailure": None, "phases": [], "admission": None,
                     "status": "INCOMPLETE", "sourceBeforeSaved": False}
            write_owned("control-state.json", state)
            for index, phase in enumerate(PHASES):
                started = owner["origin"] if index == 0 else now()
                allowance = (60, 600, 180, 180)[index]
                deadline = min(started + allowance, owner["workDeadline"])
                work_deadline = deadline - (3 if index == 0 else 5 if index == 3 else 15)
                if now() >= work_deadline:
                    remember(closed_failure(phase, "BOOTSTRAP", "DEADLINE_EXCEEDED"))
                    first = recover_primary() or first
                    state["firstFailure"] = first
                    break
                row = watch(plan_sha, phase, started, deadline, work_deadline)
                state["phases"].append(row)
                first = recover_primary() or first or row["firstFailure"]
                state["firstFailure"] = first
                if index == 0 and row["status"] == "PASS":
                    state["admission"] = row["result"]
                    state["sourceBeforeSaved"] = True
                write_owned("control-state.json", state)
                if (index == 0 and row["status"] != "PASS") or not row["privateCleanupVerified"]:
                    break
            state["status"] = "PASS" if first is None and len(state["phases"]) == 4 and all(
                row["status"] == "PASS" and row["firstFailure"] is None and row["privateCleanupVerified"]
                and row["childTerminationVerified"] for row in state["phases"]) else "FAIL"
            bounded(owner["workDeadline"])
            write_owned("control-state.json", state)
    except BaseException as error:
        try:
            first = recover_primary() or first
        except BaseException:
            pass
        first = first or remember(closed_failure(phase, "BOOTSTRAP", error_code(error)))
        if state is not None:
            state["firstFailure"] = first
            state["status"] = "FAIL"
            try:
                write_owned("control-state.json", state)
            except BaseException:
                pass
        return 1
    return 0 if state and state["status"] == "PASS" else 1

def prepare_finalization(context):
    """Called only by the independently clocked inline finalizer, before D-15."""
    deadline = context["verificationDeadline"]
    with absolute(deadline):
        own(context["planSha256"])
        state = strict(read_owned("control-state.json", 1048576))
        exact(state, ("format", "identity", "firstFailure", "phases", "admission", "status", "sourceBeforeSaved"))
        need(state["format"] == 1 and state["identity"] == ids() and state["status"] in ("PASS", "FAIL", "INCOMPLETE")
             and type(state["phases"]) is list and len(state["phases"]) <= 4, "STATE_REJECTED")
        boolean(state["sourceBeforeSaved"])
        saved = check_failure(state["firstFailure"]) if state["firstFailure"] is not None else None
        if saved is not None:
            need(saved["phase"] in PHASES and PHASES.index(saved["phase"]) <= len(state["phases"]), "STATE_REJECTED")
        rows = {}
        for index, row in enumerate(state["phases"]):
            exact(row, ("phase", "status", "firstFailure", "privateCleanupVerified", "childTerminationVerified",
                        "durationMs", "result", "reader"))
            need(row["phase"] == PHASES[index] and row["status"] in ("PASS", "FAIL"), "STATE_REJECTED")
            if row["firstFailure"] is not None:
                need(check_failure(row["firstFailure"])["phase"] == row["phase"], "STATE_REJECTED")
            boolean(row["privateCleanupVerified"])
            boolean(row["childTerminationVerified"])
            integer(row["durationMs"])
            if index == 1:
                need(row["result"] is None, "STATE_REJECTED")
                if row["reader"] is not None:
                    project_reader(row)
            else:
                need(row["reader"] is None, "STATE_REJECTED")
                if row["result"] is not None:
                    if index == 2:
                        check_b9(row["result"])
                    elif index == 3:
                        check_debian(row["result"])
            if row["status"] == "PASS":
                need(row["firstFailure"] is None and row["privateCleanupVerified"]
                     and row["childTerminationVerified"], "STATE_REJECTED")
                if index == 1:
                    projected = project_reader(row)
                    need(projected["status"] == "PASS" and projected["firstFailure"] is None
                         and all(request["firstFailure"] is None for request in projected["requests"]), "STATE_REJECTED")
                elif index in (2, 3):
                    need(row["result"] is not None, "STATE_REJECTED")
            rows[row["phase"]] = row
        admitted = state["admission"]
        if admitted is not None:
            exact(admitted, ("format", "status", "identity", "authorityFreeze", "authorityTree",
                             "historicalProduct", "historicalProductTree", "sourceValidated",
                             "historicalFailuresUnchanged", "newQualificationDeclared"))
            exact(admitted["identity"], ("run", "attempt", "qualification", "job", "tree"))
            integer(admitted["identity"]["job"], 9007199254740991)
            need(admitted["identity"]["run"] == ids()["run"] and admitted["identity"]["attempt"] == ids()["attempt"]
                 and admitted["identity"]["qualification"] == ids()["qualification"]
                 and re.fullmatch(r"[0-9a-f]{40}", admitted["identity"]["tree"])
                 and admitted["format"] == 1 and admitted["status"] == "PASS" and admitted["sourceValidated"] is True
                 and admitted["authorityFreeze"] == R["freeze"] and admitted["authorityTree"] == R["freezeTree"]
                 and admitted["historicalProduct"] == R["product"] and admitted["historicalProductTree"] == R["productTree"]
                 and admitted["historicalFailuresUnchanged"] is True and admitted["newQualificationDeclared"] is False,
                 "SCHEMA_REJECTED")
            need(state["sourceBeforeSaved"] and rows.get(PHASES[0], {}).get("result") == admitted, "STATE_REJECTED")
        else:
            need(not state["sourceBeforeSaved"] and rows.get(PHASES[0], {}).get("result") is None
                 and rows.get(PHASES[0], {}).get("status") != "PASS", "STATE_REJECTED")
        rejected = []
        immutable = recover_primary(rejected=rejected)
        candidates = [item for item in (immutable, context["firstFailure"], saved) if item is not None]
        if candidates:
            context["firstFailure"] = min(candidates, key=lambda item: PHASES.index(check_failure(item)["phase"]))
        context["primaryRejected"] = context["primaryRejected"] or bool(rejected)
        before = strict(read_owned("tracked-before.json", 16384))
        after = tracked(deadline)
        need(after == before, "TRACKED_REJECTED")
        context["sourceVerified"] = True
        for pin in [R["central"], R["companion"], R["agents"], *R["sourcePins"]]:
            source_pin(pin, deadline)
        need(admitted is not None and admitted["identity"]["tree"] == after["tree"], "ADMISSION_REJECTED")
        metadata = settle_usage(persist=False)
        summaries = []
        for phase in PHASES:
            row = rows.get(phase)
            summaries.append({"phase": phase, "status": row["status"] if row else "NOT_REACHED",
                              "firstFailure": row["firstFailure"] if row else None,
                              "privateCleanupVerified": row["privateCleanupVerified"] if row else None,
                              "childTerminationVerified": row["childTerminationVerified"] if row else None,
                              "durationMs": row["durationMs"] if row else 0})
        terminal = state["status"] == "PASS" and state["sourceBeforeSaved"] is True and state["firstFailure"] is None
        valid_rows = len(rows) == 4 and all(row["status"] == "PASS" and row["firstFailure"] is None
                         and row["privateCleanupVerified"] and row["childTerminationVerified"] for row in rows.values())
        need(state["status"] != "PASS" or terminal and valid_rows, "STATE_REJECTED")
        need(context["producerOutcome"] in ("success", "failure", "cancelled", "skipped"), "STATE_REJECTED")
        all_passed = (terminal and valid_rows and context["firstFailure"] is None and not context["primaryRejected"]
                      and context["producerOutcome"] == "success")
        context["terminalPass"] = all_passed
        files = {
            "diagnostic-summary.json": {"format": 1, "status": "PASS" if all_passed else "FAIL",
                "identity": admitted["identity"], "authorityFreeze": R["freeze"], "authorityTree": R["freezeTree"],
                "historicalProduct": R["product"], "historicalProductTree": R["productTree"],
                "phases": summaries, "firstFailure": context["firstFailure"], "sourceVerified": True,
                "cleanupVerified": False, "deadlineVerified": False,
                "metadataCalls": metadata["calls"], "metadataBytes": metadata["bytes"],
                "testsRerun": False, "assetsExecuted": False, "productChanges": False, "originalFailuresChanged": False,
                "newQualificationDeclared": False},
            "canonical-reader-substeps.json": project_reader(rows.get(PHASES[1])),
            "b9-failure-classification.json": public_observation(PHASES[2], rows.get(PHASES[2]), check_b9),
            "debian-entry-observation.json": public_observation(PHASES[3], rows.get(PHASES[3]), check_debian),
        }
        for name, value in files.items():
            need(len(encoded(value)) <= R["public"]["perFileLimits"][name], "SCHEMA_REJECTED")
        bounded(deadline)
        return files

def entry():
    try:
        need(len(sys.argv) in (3, 4), "STATE_REJECTED")
        if sys.argv[1] == "run" and len(sys.argv) == 3:
            return run_main(sys.argv[2])
        if sys.argv[1] == "child" and len(sys.argv) == 4 and sys.argv[2] in PHASES:
            return worker(sys.argv[3], sys.argv[2])
        raise Rejected("STATE_REJECTED")
    except BaseException:
        # No raw traceback, message, command stream or environment is exposed.
        return 1

if __name__ == "__main__":
    sys.exit(entry())
