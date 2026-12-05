"""Stage qualified continuation evidence for the existing Native reviewer."""
import hashlib
import json
import os
import stat
from pathlib import Path

ROOT = Path("/home/runner/work/_temp/sol-native-recovery")
DESTINATION = ROOT / "data/orchestra/tool-output"
SOURCE_FILES = (
    "continuation_window_r15.py",
    "continuation_credential_r15.py",
    "native_refresh_continuation_r15.ts",
)
ASSET_FILES = (
    ("authorization", "owner-authorization.json"),
    ("credentialReceipt", "credential-receipt.json"),
    ("watcherReceipt", "watcher-stage.json"),
)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=True).encode()


def expected_files(state, env):
    window = env["continuationWindow"]
    window.check_state(state, env)
    continuation = state["continuationWindow"]
    source = env["files"]
    names = {}
    for name in SOURCE_FILES:
        raw = source.get(name)
        if not isinstance(raw, bytes) or not raw:
            raise ValueError("qualified continuation reviewer source missing: " + name)
        names[name] = raw
    for key, name in ASSET_FILES:
        names[name] = window.unpack(continuation[key])
    prefix = "sol-continuation-r15-" + sha(encoded(continuation))[:12] + "-"
    return {prefix + name: raw for name, raw in names.items()}


def descriptors(files):
    return [{"path": str(DESTINATION / name), "bytes": len(raw), "sha256": sha(raw)}
            for name, raw in files.items()]


def review_text(rows):
    return "Continuation window evidence for Standard review:\n" + "\n".join(
        f"- {row['path']} ({row['bytes']} bytes, SHA256 {row['sha256']})" for row in rows
    ) + "\n"


def check_permissions(reviewer, rules, rows):
    for row in rows:
        path = row["path"]
        if reviewer.effect(rules, "read", path) != "allow" or reviewer.effect(rules, "external_directory", path) != "allow":
            raise ValueError("existing reviewer permissions do not allow continuation evidence")


def stage(state, env, *, create=False):
    files = expected_files(state, env)
    rows = descriptors(files)
    text = review_text(rows)
    if not create:
        return {"files": rows, "text": text}

    reviewer = env["nativeModules"]["c6_evidence_v5"]
    parent, rules = reviewer.registered_permissions()
    if parent != DESTINATION:
        raise ValueError("existing reviewer output directory differs")
    check_permissions(reviewer, rules, rows)
    fd = reviewer.destination_fd(DESTINATION)
    try:
        for name, raw in files.items():
            observed = reviewer.install(fd, name, raw)
            if (observed.get("bytes") != len(raw) or observed.get("sha256") != sha(raw)
                    or observed.get("mode") != "0400" or observed.get("regular") is not True):
                raise ValueError("continuation reviewer stage differs: " + name)
            info = os.stat(name, dir_fd=fd, follow_symlinks=False)
            if (not stat.S_ISREG(info.st_mode) or info.st_uid != os.getuid() or info.st_nlink != 1
                    or stat.S_IMODE(info.st_mode) != 0o400 or info.st_size != len(raw)):
                raise ValueError("continuation reviewer file metadata differs: " + name)
    finally:
        os.close(fd)
    verify(state, env)
    return {"files": rows, "text": text}


def verify(state, env):
    files = expected_files(state, env)
    rows = descriptors(files)
    reviewer = env["nativeModules"]["c6_evidence_v5"]
    parent, rules = reviewer.registered_permissions()
    if parent != DESTINATION:
        raise ValueError("existing reviewer output directory differs")
    check_permissions(reviewer, rules, rows)
    fd = reviewer.destination_fd(DESTINATION)
    try:
        for name, raw in files.items():
            observed = reviewer.observe(fd, name, sha(raw))
            if observed is None or observed.get("bytes") != len(raw) or observed.get("sha256") != sha(raw):
                raise ValueError("continuation reviewer file is absent or changed: " + name)
            if env["guard"].regular(DESTINATION / name, mode=0o400) != raw:
                raise ValueError("continuation reviewer file bytes differ: " + name)
    finally:
        os.close(fd)
    return {"files": rows, "text": review_text(rows)}
