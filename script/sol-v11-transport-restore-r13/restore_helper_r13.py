#!/usr/bin/env python3
"""Cold r13 filesystem restoration and read-only source preservation.

Native database and input boundaries are verified separately. No native API is
called here, and state(binding, False) deliberately never reads the native DB.
"""
import argparse
import base64
import contextlib
import datetime
import hashlib
import hmac
import io
import json
import os
from pathlib import Path, PurePosixPath
import re
import socket
import stat
import subprocess
import sys
import types
import zipfile

sys.dont_write_bytecode = True
ROOT = Path("/home/runner/work/_temp/sol-native-recovery")
CASE = Path("/home/runner/work/hugr-orchestra/hugr-orchestra")
RUNTIME = ROOT / "runtime"
TRANSPORT = ROOT / "operator/transport-r13"
HERE = Path(__file__).resolve().parent
SOURCE_HOST = {"runID": 46870857460, "jobID": 143434617692, "attempt": 2}
DELTA_HOST = {"runID": 46811122274, "jobID": 143221740085, "attempt": 1}
SID = "ses_ddcdd167effe1eV28PIu3oGtEJ"
PROJECT = "6d2de99a197af9c167f4291bc31321b4dd341c0c"
REV = "541ca9da4779a96a11eb6e0df36ec3c9aaf14127"
TREE = "5151455c82e888bcfdfd019fb46870326bf9de59"
CASE_HEAD = "3c199f8ba92a808da542b387ef869dacf73cf9a2"
CASE_TREE = "e31ac27d009ee9112a62ebce499f7f0b12225614"
INDEX_SHA = "8172d4007c780cdce979334ff866d826cd723a8d2e3c08d45d6a7c0f9ae47992"
REFS_SHA = "d7449c15a1a0656f252ce2f57627279023e4ae608defef42b23236b522af6b66"
INVENTORY_SHA = "85bf47eecb22e7f1e20640c2f692f706e48cc47ff9a7dffda4b0407d7b25f2f9"
FACTS_SHA = "f353bf51c402460762a1349b2cc1ac19266b6335ad6f01ae9005c55ca29c25b5"
MATERIALIZER_SHA = "810376d65de43551cd53b766d513eb0e311674f6c0499d1d1bf3e118b2a5c888"
MATERIALIZATION_MANIFEST_SHA = "29b54a56cdc6fc99cc836b31a333a11b494c0e0391aa69707f4baddd849ca6c6"
MATERIALIZATION_READBACK_SHA = "f1b2fe522e594eadbe93c7c9c59aaea6daea3e86a7b4eb2b4b042fe938883f31"
SUPPLEMENT_SHA = "09c8dab3ed707f2bdbf018b62e0aa940d0e26c5112229ee319c7f73c17a099a8"
LEGACY_BINDING_SHA = "fd29f4a2befd194a398821366110e6bf5743215fffc27846a6826da3d3dcdf09"
LEGACY_ARCHIVE_SHA = "7c3476e7cd0ac6d1acd1c0885c61cd0db8b6ad0e1b7612cc9f5351337975d982"
LEGACY_MANIFEST_SHA = "9c52a321c0835e1dfec1a71f321b7bb7ba468a524c98ce94a10b60f2b9677690"
LEGACY_HELPER_SHA = "2e931071b34bb85145d1fb193827816906be5b0cb0ce0a574bab3713dabc1bd2"
LEGACY_VENDOR_SHA = "2935e9a7fb2c4cbfa6c446c133a08c0ef2b57b69e4a553074d5f3a34cf566823"
PAIR = {
    "orchestra.sqlite": {"bytes": 957194240, "sha256": "d01c8d8dfb77e8af7c88f7893acce0df644a80c0e1ac0263ef2624e07f17a0e5"},
    "authoring.sqlite3": {"bytes": 651264, "sha256": "860a305e2a406fb76ab76c780c8e4eebcbe3b52a185b10845d2a2042833139b2"},
}
CHECKPOINT_ID = "c4221d44f7fd45a3b5ee14e44f1acdb2"
CHECKPOINT_RECEIPT_SHA = "5d96b469f56037d5316dab83102418a57a22c141f1c840806651ceadbf859f60"
CHECKPOINT_CIPHER_SHA = "cb52e97e1a688b1e74a66e442de6cf341c1d70a3c3883a5bc8c7712ed426a11c"
CHECKPOINT_RESTORE_SHA = "fe308aa5d404a8157313ff6960a3c25e578704a347d5f9588701e51fd2be4c1c"
CHECKPOINT_ZIP = {"artifactID": 15631595272, "bytes": 958082194,
                  "sha256": "bdb33580cdf2a63066a7ab230e9633578235cad53a7e06b7ce64a52376c8850f"}
PUBLIC_KEY_SHA = "79b28c90f02cb1b765894195a412b85909e2cb430dce8a4287a7414d887f9a4a"
ENVELOPE_SHA = "338877dd830f05cc171ec48e3e03fcb457f5a177c36460c20f600c6f10c4b3d6"
CUSTODY_RECIPIENT_BYTES = 63
CUSTODY_RECIPIENT_SHA = "647a4ae36611483d04f2a31234f7df31976ab9140b8896c036dd83fbc735295b"
CASE_FILES = {"packages/tui/src/util/error.ts", "packages/tui/test/util/error.test.ts", "packages/tui/src/util/record.ts"}
V10_TOKEN = "arm-9c59528e87ffa04cd249a27ec150be3d"
MAX_ARCHIVE = 1024 * 1024 * 1024
MAX_SUPPLEMENT = 72 * 1024 * 1024
HEX64 = re.compile(r"[a-f0-9]{64}\Z")
HEX40 = re.compile(r"[a-f0-9]{40}\Z")
LEGACY_LOADER = """vendor = HERE / "sol-native-rehost-v10-qualified.py"
if vendor.is_symlink() or not vendor.is_file() or hashlib.sha256(vendor.read_bytes()).hexdigest() != VENDOR_SHA256:
    raise SystemExit("The exact qualified V10 primitive source is required.")
spec = importlib.util.spec_from_file_location("sol_qualified_v10", vendor)
B = importlib.util.module_from_spec(spec)
spec.loader.exec_module(B)
"""


class Refusal(ValueError):
    pass


def need(ok, message):
    if not ok:
        raise Refusal(message)


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, allow_nan=False, indent=2) + "\n").encode()


def parse(raw):
    def unique(pairs):
        result = {}
        for key, value in pairs:
            need(key not in result, "Duplicate JSON key")
            result[key] = value
        return result
    return json.loads(raw, object_pairs_hook=unique,
                      parse_constant=lambda _: (_ for _ in ()).throw(Refusal("Non-finite JSON")))


def relative(value):
    need(isinstance(value, str) and value and not any(ord(c) < 32 for c in value), "Unsafe relative path")
    p = PurePosixPath(value)
    need(not p.is_absolute() and ".." not in p.parts and "." not in p.parts
         and str(p) == value and "\\" not in value, "Noncanonical relative path")
    return value


def regular(path, limit=16 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "Canonical non-symlink source required")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and not stat.S_IMODE(before.st_mode) & 0o022 and before.st_size <= limit,
             "Owned bounded regular source required")
        raw = stream.read(limit + 1)
        after = os.fstat(stream.fileno())
    current = path.lstat()
    for key in ("st_dev", "st_ino", "st_size", "st_mode", "st_mtime_ns", "st_ctime_ns", "st_nlink"):
        need(getattr(before, key) == getattr(after, key) == getattr(current, key), "Source changed while reading")
    need(len(raw) == before.st_size <= limit, "Source read was incomplete")
    return raw, {"path": str(path), "bytes": len(raw), "sha256": sha(raw), "mode": stat.S_IMODE(before.st_mode)}


def hash_file(path, limit=2 * 1024 * 1024 * 1024):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path, "Canonical non-symlink source required")
    fd = os.open(path, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, "rb") as stream:
        before = os.fstat(stream.fileno())
        need(stat.S_ISREG(before.st_mode) and before.st_uid == os.getuid() and before.st_nlink == 1
             and not stat.S_IMODE(before.st_mode) & 0o022 and before.st_size <= limit,
             "Owned bounded regular source required")
        digest = hashlib.sha256()
        for block in iter(lambda: stream.read(1024 * 1024), b""):
            digest.update(block)
        after = os.fstat(stream.fileno())
    current = path.lstat()
    for key in ("st_dev", "st_ino", "st_size", "st_mode", "st_mtime_ns", "st_ctime_ns", "st_nlink"):
        need(getattr(before, key) == getattr(after, key) == getattr(current, key), "Source changed while hashing")
    return {"path": str(path), "bytes": before.st_size, "sha256": digest.hexdigest(),
            "mode": stat.S_IMODE(before.st_mode)}


def read_exact(path, oracle, limit=16 * 1024 * 1024):
    raw, desc = regular(path, limit)
    need(desc["sha256"] == oracle["sha256"] and ("bytes" not in oracle or desc["bytes"] == oracle["bytes"]),
         "Pinned source bytes differ")
    return raw


def parent_directories(path, base):
    path, base = Path(path), Path(base)
    need(path.is_absolute() and path.is_relative_to(base) and base.resolve(strict=True) == base,
         "Write is outside its approved root")
    current = base
    for part in path.parent.relative_to(base).parts:
        current /= part
        if not current.exists():
            current.mkdir(mode=0o700)
            parent_fd = os.open(current.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(parent_fd)
            finally:
                os.close(parent_fd)
        need(current.is_dir() and not current.is_symlink() and current.resolve(strict=True) == current,
             "Destination parent is not a physical directory")


def write_new(path, raw, mode=0o400, base=ROOT):
    parent_directories(path, base)
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, mode)
    with os.fdopen(fd, "wb") as out:
        os.fchmod(out.fileno(), mode)
        out.write(raw); out.flush(); os.fsync(out.fileno())
    parent_fd = os.open(Path(path).parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(parent_fd)
    finally:
        os.close(parent_fd)
    actual = hash_file(path)
    need(actual["bytes"] == len(raw) and actual["sha256"] == sha(raw) and actual["mode"] == mode,
         "Exclusive write readback differs")


def git(directory, *args):
    return subprocess.run(["git", "--no-optional-locks", "--no-replace-objects",
                           "-C", str(directory), *args], stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, check=True).stdout


def load_legacy(directory=None):
    directory = HERE / "qualified" if directory is None else Path(directory)
    vendor_path = directory / "sol-native-rehost-v10-qualified.py"
    helper_path = directory / "sol-native-transport-recovery-r11.py"
    vendor_raw = read_exact(vendor_path, {"sha256": LEGACY_VENDOR_SHA})
    helper_raw = read_exact(helper_path, {"sha256": LEGACY_HELPER_SHA})
    source = helper_raw.decode()
    need(source.count(LEGACY_LOADER) == 1, "Qualified loader transformation is not unique")
    vendor = types.ModuleType("r13_verified_legacy_vendor")
    vendor.__file__ = str(vendor_path)
    exec(compile(vendor_raw, str(vendor_path), "exec"), vendor.__dict__)
    module = types.ModuleType("r13_verified_legacy_parser")
    module.__file__ = str(helper_path)
    module.B = vendor
    exec(compile(source.replace(LEGACY_LOADER, "", 1), str(helper_path), "exec"), module.__dict__)
    # Only the verified-byte loader changes. No old install/state/native verifier is called.
    return module


def validate_host(host):
    need(isinstance(host, dict) and set(host) == {"runID", "jobID", "attempt", "workflowSource", "branch"},
         "Actual complete executionHost required")
    need(all(type(host[k]) is int and host[k] > 0 for k in ("runID", "jobID", "attempt"))
         and host["runID"] not in (46773168140, 46811122274, 46860061545, 46870857460)
         and HEX40.fullmatch(host["workflowSource"]) and host["branch"] == "sol-v10-transport",
         "A distinct observed execution host is required")


def hosted_expected():
    return {"required": True, "worktree": str(CASE), "receiptDirectory": str(ROOT / "hosted-review-receipts"),
            "publicKey": {"path": str(ROOT / "operator/hosted-review-public-key"),
                          "bytes": 60, "sha256": PUBLIC_KEY_SHA, "mode": 0o400},
            "envelopes": [{"path": str(ROOT / "hosted-review-receipts" / (CASE_HEAD + ".json")),
                           "bytes": 5149, "sha256": ENVELOPE_SHA, "mode": 0o400}],
            "env": {"ORCHESTRA_REVIEW_CI_REQUIRED": "1", "ORCHESTRA_REVIEW_CI_WORKTREE": str(CASE),
                    "ORCHESTRA_REVIEW_CI_DIRECTORY": str(ROOT / "hosted-review-receipts"),
                    "ORCHESTRA_REVIEW_CI_DIFF_ORDER_FILE": "/dev/null",
                    "ORCHESTRA_REVIEW_CI_GUARD_BASE": "d9785b747627c52e97b7647e94872973fb840c80"}}



def custody_recipient_expected():
    return {"path": str(ROOT / "operator/recipient.agepub"), "bytes": CUSTODY_RECIPIENT_BYTES,
            "sha256": CUSTODY_RECIPIENT_SHA, "mode": 0o400}


def verify_custody_recipient(b):
    need(b.get("custodyRecipient") == custody_recipient_expected(), "Original public custody recipient pin differs")
    actual = hash_file(ROOT / "operator/recipient.agepub", 1000)
    need(actual == b["custodyRecipient"], "Installed public custody recipient differs")
    return actual


def validate_binding(b):
    need(b.get("schema") == "sol-transport-recovery-binding-r13"
         and b.get("sourceHost") == SOURCE_HOST and b.get("historicalDeltaHost") == DELTA_HOST,
         "Source provenance differs")
    validate_host(b["executionHost"])
    need(b.get("parentSessionID") == SID and b.get("projectID") == PROJECT
         and b.get("runtime") == {"commit": REV, "tree": TREE}
         and b.get("case") == {"head": CASE_HEAD, "tree": CASE_TREE},
         "Original native identity or runtime differs")
    need(b["sourceDatabaseInventorySHA256"] == INVENTORY_SHA
         and b["sourceBoundaryFactsSHA256"] == FACTS_SHA, "Actual source boundary pins differ")
    checkpoint = b["pairedCheckpoint"]
    need(checkpoint["checkpointID"] == CHECKPOINT_ID and checkpoint["receiptSHA256"] == CHECKPOINT_RECEIPT_SHA
         and checkpoint["ciphertextSHA256"] == CHECKPOINT_CIPHER_SHA and checkpoint["ciphertextBytes"] == 958081426
         and checkpoint["artifactZIP"] == CHECKPOINT_ZIP and checkpoint["pairedFiles"] == PAIR
         and checkpoint["decryptedSourceReadbackSHA256"] == CHECKPOINT_RESTORE_SHA,
         "Actual final checkpoint provenance differs")
    legacy = b["legacy"]
    need(legacy["bindingSHA256"] == LEGACY_BINDING_SHA
         and legacy["archive"] == {"bytes": 813575105, "sha256": LEGACY_ARCHIVE_SHA}
         and legacy["cohortManifestSHA256"] == LEGACY_MANIFEST_SHA,
         "Historical reconstruction source differs")
    supplement = b["materializedSupplement"]
    need(supplement["sourceManifestSHA256"] == MATERIALIZER_SHA
         and supplement["manifestSHA256"] == MATERIALIZATION_MANIFEST_SHA
         and supplement["manifestBytes"] == 564037
         and supplement["readbackSHA256"] == MATERIALIZATION_READBACK_SHA
         and supplement["archive"] == {"bytes": 7740720, "sha256": SUPPLEMENT_SHA},
         "Actual materialized supplement pins required")
    need(b["hostedReview"] == hosted_expected(), "Signed hosted review authority or placement differs")
    need(b.get("custodyRecipient") == custody_recipient_expected(), "Original public custody recipient pin differs")
    need(b["currentCase"] == {"head": CASE_HEAD, "tree": CASE_TREE, "branch": "DETACHED",
                             "indexSHA256": INDEX_SHA, "refsSHA256": REFS_SHA,
                             "statusSHA256": sha(b""), "overlays": []},
         "Current captured case/index differs")
    need(b.get("nativeInputsCreated") is False and b.get("nativeVerdictCreated") is False
         and b.get("nativeReviewTerminal") is False, "Transport cannot create native authority")
    need(isinstance(b.get("boundary"), dict) and type(b["boundary"].get("nativeInputsPending")) is int
         and b["boundary"]["nativeInputsPending"] >= 0, "Observed pending boundary is missing")
    need(isinstance(b["currentPolicy"].get("rules"), list) and len(b["currentPolicy"]["rules"]) == 13,
         "Existing thirteen-rule policy is missing")
    return b


def validate_facts(raw, b):
    need(sha(raw) == b["sourceBoundaryFactsSHA256"] == FACTS_SHA, "Boundary facts bytes differ")
    facts = parse(raw)
    need(facts["schema"] == "sol-final-native-boundary-facts-r13"
         and facts["databaseOpenedReadOnly"] is True and facts["nativeProviderStarted"] is False
         and facts["sourceHost"] == b["sourceHost"]
         and facts["sourceDatabaseInventorySHA256"] == b["sourceDatabaseInventorySHA256"],
         "Boundary facts provenance differs")
    for name in ("boundary", "currentPolicy", "nativeEvidence"):
        need(facts[name] == b[name], "Source native fact was changed: " + name)
    return facts


def validate_materialization(manifest, b):
    need(manifest.get("schema") == "sol-v11-private-materialization-r13"
         and manifest["sourceHost"] == b["sourceHost"] and manifest["historicalDeltaHost"] == b["historicalDeltaHost"]
         and manifest["executionHost"] is None and manifest["runtime"] == REV
         and manifest["sessionID"] == SID and manifest["projectID"] == PROJECT,
         "Supplement source attribution differs")
    need(manifest["operatorSourceManifestSHA256"] == MATERIALIZER_SHA
         and manifest["sourceDatabaseInventorySHA256"] == INVENTORY_SHA
         and manifest["finalArtifact"]["checkpointID"] == CHECKPOINT_ID
         and manifest["sourceBoundary"]["nativeReviewTerminal"] is False,
         "Supplement does not preserve the actual interrupted checkpoint")
    need(manifest["nativeRecoveryInputSubmitted"] is False and manifest["nativeEventsCreated"] is False
         and manifest["freshC6Claimed"] is False and manifest["sourceAttributionChanged"] is False,
         "Supplement attempts to claim native authority")
    entries = manifest["entries"]
    need(isinstance(entries, list) and entries and len({e["name"] for e in entries}) == len(entries),
         "Supplement entries are missing or duplicated")
    return entries


def supplement_payload(raw, b):
    expected = b["materializedSupplement"]
    need(len(raw) == expected["archive"]["bytes"] and sha(raw) == expected["archive"]["sha256"],
         "Supplement archive bytes differ")
    with zipfile.ZipFile(io.BytesIO(raw)) as archive:
        infos = archive.infolist()
        need(len({i.filename for i in infos}) == len(infos)
             and sum(i.file_size for i in infos) <= MAX_SUPPLEMENT, "Supplement archive roster/size differs")
        for item in infos:
            relative(item.filename)
            need(not item.is_dir() and not stat.S_ISLNK(item.external_attr >> 16)
                 and not item.flag_bits & 1 and item.compress_type == zipfile.ZIP_STORED,
                 "Supplement has unsupported archive member")
        manifest_raw = archive.read("manifest.private.json")
        need(sha(manifest_raw) == expected["manifestSHA256"] and len(manifest_raw) == expected["manifestBytes"],
             "Materialization manifest bytes differ")
        manifest = parse(manifest_raw)
        entries = validate_materialization(manifest, b)
        need(set(archive.namelist()) == {"manifest.private.json"} | {e["name"] for e in entries},
             "Unexpected supplement archive member")
        values = {}
        for entry in entries:
            raw_entry = archive.read(entry["name"])
            need(len(raw_entry) == entry["bytes"] and sha(raw_entry) == entry["sha256"],
                 "Supplement member bytes differ")
            values["supplement:" + entry["name"]] = raw_entry
        return manifest_raw, manifest, values


def supplement_target(entry):
    cls, rel = entry["destinationClass"], relative(entry["destinationRelative"])
    need(entry["name"] == cls + "/" + rel, "Supplement member/destination mismatch")
    if cls == "case-relative":
        need(rel == ".git/index" or rel in CASE_FILES, "Supplement exceeds exact case roster")
        return CASE / rel
    need(cls == "root-relative", "Unknown supplement destination class")
    need(rel.startswith(("operator/", "data/orchestra/tool-output/", "data/orchestra/relay/",
                         "data/orchestra/maestro-arsenal/")), "Supplement destination exceeds preserved scope")
    need(not rel.startswith("operator/credential-rehydration-v10/")
         and rel not in ("runtime-ready", "checkpoint-ack.json", "operator/actions-job-id",
                         "operator/execution-source.json"), "Old volatile control was not remapped")
    return ROOT / rel


def legacy_target(entry, kind, legacy, old):
    target = legacy.base_target(entry, old) if kind == "base" else legacy.supplement_target(entry, old)
    if kind == "extra" and entry.get("role") == "captured-case-index":
        return ROOT / "operator/history-r13/source-46811122274/recovery-r11/captured-case-index.raw"
    if target == ROOT / "operator/active-review.json":
        need(entry["sha256"] == "f4df7364ef41d542ad36015518bcad2cf0559f775e60115933363c2bc43fdad1",
             "Unexpected historical active pointer")
        return ROOT / "operator/active-review-v10-before-v11.json"
    return target


def merge_entries(rows):
    """Resolve every conflict before any write. Only identical duplicates coalesce."""
    result = {}
    for row in rows:
        target = row["path"]
        need(type(row["mode"]) is int and row["mode"] in (0o400, 0o600, 0o644, 0o755)
             and type(row["bytes"]) is int and row["bytes"] >= 0 and HEX64.fullmatch(row["sha256"]),
             "Invalid restoration member descriptor")
        if target in result:
            current = result[target]
            need(all(current[k] == row[k] for k in ("bytes", "sha256", "mode")),
                 "Unexpected conflicting restoration destination")
            current["origins"] += row["origins"]
        else:
            result[target] = {**row, "origins": list(row["origins"])}
    return [result[key] for key in sorted(result)]


def compose_entries(legacy, old, base_entries, extra_entries, new_entries):
    rows = []
    for kind, entries in (("base", base_entries), ("extra", extra_entries)):
        for entry in entries:
            target = legacy_target(entry, kind, legacy, old)
            rows.append({"path": str(target), "bytes": entry["bytes"], "sha256": entry["sha256"],
                         "mode": entry["mode"], "role": entry["role"],
                         "origins": [{"archive": "legacy", "entry": entry["name"],
                                      "originalTarget": str(legacy.base_target(entry, old) if kind == "base"
                                                            else legacy.supplement_target(entry, old))}]})
    for entry in new_entries:
        rows.append({"path": str(supplement_target(entry)), "bytes": entry["bytes"], "sha256": entry["sha256"],
                     "mode": entry["mode"], "role": entry["role"],
                     "origins": [{"archive": "supplement", "entry": entry["name"],
                                  "originalTarget": str(supplement_target(entry))}]})
    return merge_entries(rows)


def metadata_entries(base_raw, extra_raw, new_raw):
    records = []
    for filename, raw, paths in (
        ("legacy-cohort", base_raw, (TRANSPORT / "legacy-cohort-manifest.private.json",
                                    ROOT / "operator/recovery-r11/cohort-manifest.private.json")),
        ("legacy-supplement", extra_raw, (TRANSPORT / "legacy-supplement-manifest.private.json",
                                         ROOT / "operator/recovery-r11/supplement-manifest.private.json")),
        ("supplement", new_raw, (TRANSPORT / "supplement-manifest.private.json",)),
    ):
        for path in paths:
            records.append({"path": str(path), "bytes": len(raw), "sha256": sha(raw), "mode": 0o400,
                            "role": "unchanged-source-manifest",
                            "origins": [{"archive": "metadata", "entry": filename, "originalTarget": str(path)}]})
    return records


def read_manifests(b, legacy):
    old_raw = read_exact(ROOT / "operator/rehost-binding-r11.json", {"sha256": LEGACY_BINDING_SHA})
    old = parse(old_raw); legacy.validate_binding(old)
    base_raw = read_exact(TRANSPORT / "legacy-cohort-manifest.private.json", {"sha256": LEGACY_MANIFEST_SHA})
    extra_raw = read_exact(TRANSPORT / "legacy-supplement-manifest.private.json",
                           {"sha256": old["supplement"]["manifestSHA256"]})
    new_raw = read_exact(TRANSPORT / "supplement-manifest.private.json",
                         {"sha256": b["materializedSupplement"]["manifestSHA256"],
                          "bytes": b["materializedSupplement"]["manifestBytes"]})
    base = legacy.validate_historical_manifest(parse(base_raw), old)
    extra = legacy.validate_supplement(parse(extra_raw), old)
    new = validate_materialization(parse(new_raw), b)
    rows = merge_entries(compose_entries(legacy, old, base, extra, new)
                         + metadata_entries(base_raw, extra_raw, new_raw))
    return old, rows


def verify_cohort_files(b):
    validate_binding(b)
    validate_facts(regular(TRANSPORT / "native-boundary-facts.json")[0], b)
    legacy = load_legacy()
    old, rows = read_manifests(b, legacy)
    for row in rows:
        actual = hash_file(row["path"])
        need(all(actual[k] == row[k] for k in ("bytes", "sha256", "mode")), "Preserved filesystem member changed")
    return {"schema": "sol-r13-filesystem-preservation-readback",
            "sourceHost": SOURCE_HOST, "legacyManifestSHA256": LEGACY_MANIFEST_SHA,
            "materializationManifestSHA256": b["materializedSupplement"]["manifestSHA256"],
            "members": len(rows), "rosterSHA256": sha(encoded(rows)),
            "databaseRead": False, "nativeTerminalClaimed": False}


def verify_case(b):
    index_before = hash_file(CASE / ".git/index")
    branch = git(CASE, "rev-parse", "--abbrev-ref", "HEAD").decode().strip()
    current = {"head": git(CASE, "rev-parse", "HEAD").decode().strip(),
               "tree": git(CASE, "rev-parse", "HEAD^{tree}").decode().strip(),
               "branch": "DETACHED" if branch == "HEAD" else branch,
               "indexSHA256": index_before["sha256"], "refsSHA256": sha(git(CASE, "show-ref", "--head")),
               "statusSHA256": sha(git(CASE, "status", "--porcelain=v1", "--untracked-files=all")), "overlays": []}
    need(current == b["currentCase"] and git(CASE, "-c", "diff.autoRefreshIndex=false", "diff", "HEAD", "--") == b"",
         "Current captured clean case differs")
    sym = []
    for line in git(CASE, "for-each-ref", "--format=%(refname)\t%(symref)").decode().splitlines():
        name, _, target = line.partition("\t")
        if target:
            sym.append({"name": name, "target": target})
    need(sym == b["gitSymbolicRefs"], "Preserved symbolic refs differ")
    need(hash_file(CASE / ".git/index") == index_before, "Read-only Git inspection changed the current index")
    return current


def verify_v10_ledger(legacy):
    path = ROOT / "data/orchestra/relay" / PROJECT
    key = regular(path / "ledger.key", 4096)[0]
    raw = regular(path / "arms" / V10_TOKEN / "ledger.jsonl", 16 * 1024 * 1024)[0]
    lines = [line for line in raw.decode().splitlines() if line.strip()]
    need(lines, "Captured V10 ledger is missing")
    last = parse(lines[-1])
    expected = {"headSequence": last["seq"], "headHMAC": last["h"]}
    result = legacy.B.ledger(key, raw, expected)
    del key
    return {"token": V10_TOKEN, "ledger": result}


def state(b, require_database=False):
    """Preserved filesystem only; DB recovery belongs to the separately gated cold phase."""
    need(require_database is False, "Use the separate full native checkpoint guard")
    validate_binding(b)
    validate_facts(regular(TRANSPORT / "native-boundary-facts.json")[0], b)
    legacy = load_legacy()
    old, _ = read_manifests(b, legacy)
    case = verify_case(b)
    verify_custody_recipient(b)
    for path in (ROOT / "operator/orchestra.json", ROOT / "config/orchestra/orchestra.json"):
        read_exact(path, {"sha256": b["configuration"]["sha256"]})
    need(b["configuration"] == old["configuration"], "Original configuration changed")
    for item in [b["hostedReview"]["publicKey"], *b["hostedReview"]["envelopes"]]:
        actual = hash_file(item["path"])
        need(actual == item, "Signed hosted review file changed")
    old_arms = legacy.verify_arms(old)
    v10 = verify_v10_ledger(legacy)
    candidate = Path(old["candidate"]["path"])
    need(git(candidate, "rev-parse", "HEAD").decode().strip() == old["candidate"]["commit"]
         and git(candidate, "rev-parse", "HEAD^{tree}").decode().strip() == old["candidate"]["tree"]
         and git(candidate, "status", "--porcelain=v1", "--untracked-files=all") == b"",
         "Preserved failed diagnostic differs")
    runtime = legacy.verify_runtime_objects(old)
    return {"currentCase": case, "configuration": b["configuration"], "historicalArms": old_arms,
            "retainedV10Arm": v10, "runtimeObjectRecovery": runtime,
            "sourceDatabaseNotInspected": True, "nativeTerminalClaimed": False}


def cold():
    need(sys.platform.startswith("linux") and ROOT.resolve(strict=True) == ROOT and CASE.resolve(strict=True) == CASE,
         "A physical isolated Linux host is required")
    for path in (ROOT / "orchestra.pid", ROOT / "runtime-ready", ROOT / "orchestra.sqlite",
                 ROOT / "authoring.sqlite3", ROOT / "operator/credential-rehydration-v10",
                 ROOT / "operator/credential-rehydration-r13/cold-bootstrap-complete-r13.json"):
        need(not os.path.lexists(path), "Cold source installation boundary is occupied")
    with socket.socket() as sock:
        sock.settimeout(1)
        need(sock.connect_ex(("127.0.0.1", 1456)) != 0, "Native runtime port is already serving")


def host_readback(b):
    host = b["executionHost"]; validate_host(host)
    expected = {key: host[key] for key in ("runID", "attempt", "workflowSource", "branch")}
    need(parse(regular(TRANSPORT / "execution-source.json")[0]) == expected
         and regular(TRANSPORT / "actions-job-id", 100)[0].decode().strip() == str(host["jobID"]),
         "Actual new-host markers differ")
    need(os.environ.get("GITHUB_RUN_ID") == str(host["runID"])
         and os.environ.get("GITHUB_RUN_ATTEMPT") == str(host["attempt"])
         and os.environ.get("GITHUB_SHA") == host["workflowSource"]
         and os.environ.get("GITHUB_REF_NAME") == host["branch"], "Actual Actions environment differs")
    need(git(RUNTIME, "rev-parse", "HEAD").decode().strip() == REV
         and git(RUNTIME, "rev-parse", "HEAD^{tree}").decode().strip() == TREE
         and git(RUNTIME, "status", "--porcelain=v1", "--untracked-files=all") == b"", "Runtime differs")
    return host


def payload_for(row, values):
    first = row["origins"][0]
    raw = values[first["archive"] + ":" + first["entry"]]
    need(len(raw) == row["bytes"] and sha(raw) == row["sha256"], "Resolved payload differs")
    for origin in row["origins"][1:]:
        other = values[origin["archive"] + ":" + origin["entry"]]
        need(other == raw, "Coalesced sources are not byte-identical")
    return raw


def preflight_targets(rows, values, diagnostic=None):
    index = None
    for row in rows:
        path = Path(row["path"])
        need(path.is_relative_to(ROOT) or path.is_relative_to(CASE), "Target outside approved roots")
        raw = payload_for(row, values)
        for ancestor in path.parents:
            if ancestor == ROOT or ancestor == CASE:
                break
            if os.path.lexists(ancestor):
                need(ancestor.is_dir() and not ancestor.is_symlink(), "Target has a symlink/non-directory parent")
        if path == CASE / ".git/index":
            need(index is None and row["sha256"] == INDEX_SHA, "Current native index must be unique")
            index = hash_file(path)
        elif os.path.lexists(path):
            existing = hash_file(path)
            matches = all(existing[k] == row[k] for k in ("bytes", "sha256", "mode"))
            if not matches and diagnostic is not None:
                diagnostic("target-conflict", {
                    "targetPathSHA256": sha(str(path).encode()),
                    "expectedBytes": row["bytes"], "expectedSHA256": row["sha256"], "expectedMode": row["mode"],
                    "actualBytes": existing["bytes"], "actualSHA256": existing["sha256"], "actualMode": existing["mode"]})
            need(matches, "Preexisting target conflicts with preserved bytes")
    need(index is not None, "Current captured index is missing")
    return index


def restore_git(legacy, old, payload):
    entries, values = payload["baseEntries"], payload["values"]
    refs_raw = values[legacy.B.role(entries, "case-refs-snapshot")["name"]]
    need(sha(refs_raw) == REFS_SHA, "Historical private refs differ")
    refs = {}
    for line in refs_raw.decode().splitlines():
        oid, ref = line.split(" ", 1)
        need(HEX40.fullmatch(oid) and (ref == "HEAD" or re.fullmatch(r"refs/[A-Za-z0-9._/-]+", ref))
             and ref not in refs, "Unsafe preserved Git ref")
        refs[ref] = oid
    need(refs.pop("HEAD") == CASE_HEAD, "Preserved case HEAD differs")
    for role in ("repository-refs-bundle", "candidate-bundle"):
        path = legacy.base_target(legacy.B.role(entries, role), old)
        git(CASE, "bundle", "verify", str(path)); git(CASE, "bundle", "unbundle", str(path))
    for item in old["runtimeObjects"]["bundles"]:
        path = ROOT / item["destinationRelative"]
        git(RUNTIME, "bundle", "verify", str(path)); git(RUNTIME, "bundle", "unbundle", str(path))
    legacy.import_runtime_packs(old)
    for oid in set(refs.values()) | {CASE_HEAD, old["candidate"]["commit"]}:
        need(git(CASE, "cat-file", "-t", oid).decode().strip() in ("commit", "tag"), "Preserved Git object absent")
    symbolic = {row["name"]: row["target"] for row in old["gitSymbolicRefs"]}
    for line in git(CASE, "for-each-ref", "--format=%(refname)\t%(symref)").decode().splitlines():
        ref, _, target = line.partition("\t")
        if target:
            git(CASE, "symbolic-ref", "--delete", ref)
    existing = dict((ref, oid) for oid, ref in
                    (line.split(" ", 1) for line in git(CASE, "show-ref").decode().splitlines()))
    commands = ["start"]
    for ref, oid in sorted(existing.items()):
        if ref not in refs or ref in symbolic:
            commands.append("delete " + ref + " " + oid)
    for ref, oid in sorted(refs.items()):
        if ref not in symbolic:
            commands.append("update " + ref + " " + oid)
    commands += ["prepare", "commit"]
    subprocess.run(["git", "--no-optional-locks", "--no-replace-objects", "-C", str(CASE), "update-ref", "--stdin"],
                   input=("\n".join(commands) + "\n").encode(), stdout=subprocess.PIPE,
                   stderr=subprocess.PIPE, check=True)
    for ref, target in symbolic.items():
        need(ref in refs and target in refs and refs[ref] == refs[target], "Preserved symbolic ref differs")
        git(CASE, "symbolic-ref", ref, target)
    git(CASE, "worktree", "add", "--detach", old["candidate"]["path"], old["candidate"]["commit"])


def install(b, base_archive, new_archive, diagnostic=None):
    mark = diagnostic if diagnostic is not None else lambda phase, details=None: None
    mark("filesystem-source-and-host")
    validate_binding(b)
    validate_facts(regular(TRANSPORT / "native-boundary-facts.json")[0], b)
    host = host_readback(b); cold()
    mark("filesystem-case")
    need(git(CASE, "rev-parse", "HEAD").decode().strip() == CASE_HEAD
         and git(CASE, "status", "--porcelain=v1", "--untracked-files=all") == b"",
         "Initial isolated case is not the original clean case")
    need(not os.path.lexists(TRANSPORT / "install-attempt.json"), "Preserve prior install attempt; no retry")
    mark("filesystem-supplement")
    new_raw = read_exact(new_archive, b["materializedSupplement"]["archive"], MAX_SUPPLEMENT)
    manifest_raw, manifest, new_values = supplement_payload(new_raw, b)
    mark("filesystem-legacy-binding")
    old_key = "supplement:root-relative/operator/rehost-binding-r11.json"
    old_raw = new_values[old_key]
    need(sha(old_raw) == LEGACY_BINDING_SHA, "Historical source binding changed")
    legacy = load_legacy(); old = parse(old_raw); legacy.validate_binding(old)
    need(old["installationArchive"]["sha256"] == LEGACY_ARCHIVE_SHA
         and b["configuration"] == old["configuration"] and b["gitSymbolicRefs"] == old["gitSymbolicRefs"],
         "Historical base configuration/refs changed")
    need(not os.path.lexists(old["candidate"]["path"]), "Diagnostic worktree destination is occupied")
    mark("filesystem-base-archive")
    base_raw = read_exact(base_archive, b["legacy"]["archive"], MAX_ARCHIVE)
    payload = legacy.archive_payload(base_raw, old)
    mark("filesystem-compose-roster")
    rows = compose_entries(legacy, old, payload["baseEntries"], payload["extraEntries"], manifest["entries"])
    rows = merge_entries(rows + metadata_entries(payload["original"], payload["supplementRaw"], manifest_raw))
    values = {"legacy:" + key: value for key, value in payload["values"].items()}
    values.update(new_values)
    values.update({"metadata:legacy-cohort": payload["original"],
                   "metadata:legacy-supplement": payload["supplementRaw"], "metadata:supplement": manifest_raw})
    mark("filesystem-preflight-targets")
    initial_index = preflight_targets(rows, values, diagnostic)
    # All conflicts have been resolved before creating an attempt or changing a file.
    mark("filesystem-attempt")
    write_new(TRANSPORT / "install-attempt.json", encoded({
        "schema": "sol-r13-filesystem-install-attempt", "createdAt": now(), "executionHost": host,
        "sourceHost": SOURCE_HOST, "bindingSHA256": sha(regular(TRANSPORT / "binding.json")[0]),
        "currentIndexBefore": initial_index, "automaticRetryPermitted": False, "nativeEventsCreated": False}))
    mark("filesystem-install-files")
    for row in rows:
        path = Path(row["path"])
        if path == CASE / ".git/index" or path.exists():
            continue
        write_new(path, payload_for(row, values), row["mode"], CASE if path.is_relative_to(CASE) else ROOT)
    mark("filesystem-restore-git")
    restore_git(legacy, old, payload)
    mark("filesystem-install-index")
    index_row = next(row for row in rows if Path(row["path"]) == CASE / ".git/index")
    index_path = CASE / ".git/index"
    need(hash_file(index_path) == initial_index, "Fresh index changed before exact captured-index installation")
    temporary = CASE / ".git/index.r13-private-new"
    write_new(temporary, payload_for(index_row, values), index_row["mode"], CASE)
    os.replace(temporary, index_path)
    index_parent_fd = os.open(index_path.parent, os.O_RDONLY | os.O_DIRECTORY)
    try:
        os.fsync(index_parent_fd)
    finally:
        os.close(index_parent_fd)
    need(hash_file(index_path)["sha256"] == INDEX_SHA, "Captured current index installation differs")
    mark("filesystem-config")
    config = regular(ROOT / "operator/orchestra.json")[0]
    write_new(ROOT / "config/orchestra/orchestra.json", config, 0o600)
    mark("filesystem-state-readback")
    observed = state(b, False)
    mark("filesystem-cohort-readback")
    roster = verify_cohort_files(b)
    result = {"schema": "sol-r13-filesystem-installation", "completedAt": now(), "executionHost": host,
              "sourceHost": SOURCE_HOST, "historicalDeltaHost": DELTA_HOST,
              "materializationManifestSHA256": b["materializedSupplement"]["manifestSHA256"],
              "members": len(rows), "rosterSHA256": sha(encoded(rows)), "filesystem": observed,
              "cohort": roster, "currentIndexRestoredLast": True, "nativeDatabasesPrecreated": False,
              "runtimeStarted": False, "nativeInputsCreated": False, "nativeVerdictCreated": False,
              "automaticRetryPermitted": False}
    mark("filesystem-receipt")
    write_new(TRANSPORT / "filesystem-installation.json", encoded(result))
    return result


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--binding", required=True, type=Path)
    parser.add_argument("--binding-sha256", required=True)
    sub = parser.add_subparsers(dest="phase", required=True)
    command = sub.add_parser("install")
    command.add_argument("--base-archive", required=True, type=Path)
    command.add_argument("--supplement-archive", required=True, type=Path)
    sub.add_parser("filesystem-readback")
    args = parser.parse_args()
    os.umask(0o077)
    need(args.binding == TRANSPORT / "binding.json", "New control namespace is required")
    b = parse(read_exact(args.binding, {"sha256": args.binding_sha256}))
    validate_binding(b)
    if args.phase == "install":
        result = install(b, args.base_archive, args.supplement_archive)
    else:
        result = {"filesystem": state(b, False), "cohort": verify_cohort_files(b)}
    print(json.dumps(result, ensure_ascii=False))


if __name__ == "__main__":
    try:
        main()
    except Exception:
        print('{"state":"stopped-reconcile-without-retry","nativeVerdictCreated":false}', file=sys.stderr)
        raise SystemExit(2)
