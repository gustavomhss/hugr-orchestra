"""Bound the separately retained owner preparation without changing its bytes."""
from pathlib import Path
import hashlib
import json
import re
import stat

REFERENCE_SCHEMA = "sol-native-tail-owner-reference-r15"
COMPACT_SCHEMA = "sol-native-tail-prepared-owner-ref-r15"
INLINE_SCHEMA = "sol-native-tail-prepared-r15"
EVIDENCE_LIMIT = 128 * 1024 * 1024


def need(condition, reason):
    if not condition:
        raise ValueError("Tail owner reference: " + reason)


def is_reference(value):
    return type(value) is dict and value.get("schema") == REFERENCE_SCHEMA


def checked(value):
    need(is_reference(value) and set(value) == {"schema", "bytes", "sha256"}
         and type(value["bytes"]) is int and 0 < value["bytes"] <= EVIDENCE_LIMIT
         and isinstance(value["sha256"], str) and re.fullmatch("[0-9a-f]{64}", value["sha256"]),
         "exact bounded owner reference required")
    return value


def descriptor(raw):
    need(type(raw) is bytes and 0 < len(raw) <= EVIDENCE_LIMIT, "bounded owner bytes required")
    return {"schema": REFERENCE_SCHEMA, "bytes": len(raw), "sha256": hashlib.sha256(raw).hexdigest()}


def resolved(reference, raw):
    need(checked(reference) == descriptor(raw), "owner bytes, length or SHA256 differ")
    owner = json.loads(raw)
    need(type(owner) is dict and type(owner.get("r15Authority")) is dict,
         "owner preparation with actual authority required")
    return raw, owner


def installed(directory, reference, read):
    path = Path(directory) / (checked(reference)["sha256"] + ".json")
    before = path.lstat()
    need(stat.S_ISREG(before.st_mode) and stat.S_IMODE(before.st_mode) == 0o400
         and before.st_size == reference["bytes"], "physical readonly installed owner preparation required")
    raw = read(path, limit=EVIDENCE_LIMIT)
    after = path.lstat()
    fields = ("st_dev", "st_ino", "st_size", "st_mode", "st_uid", "st_gid", "st_nlink", "st_ctime_ns", "st_mtime_ns")
    need(all(getattr(before, key) == getattr(after, key) for key in fields),
         "installed owner preparation changed during readback")
    return resolved(reference, raw)


def compact(prepared):
    schema = prepared.get("schema")
    need(schema in (INLINE_SCHEMA, COMPACT_SCHEMA), "current preparation schema required")
    reference = prepared["links"]["ownerPreparation"]
    if schema == COMPACT_SCHEMA:
        checked(reference)
        need("r15Authority" not in prepared, "compact preparation repeats owner authority")
        return True
    need(not is_reference(reference) and isinstance(prepared.get("r15Authority"), dict),
         "inline preparation requires its historical evidence and authority fields")
    return False



def check_operation(owner_link, operation):
    if is_reference(owner_link):
        need(operation.get("ownerPreparationReference") == checked(owner_link),
             "operation refers to different owner bytes")
    else:
        need("ownerPreparationReference" not in operation, "inline operation claims an external owner reference")
