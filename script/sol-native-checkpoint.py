#!/usr/bin/env python3
"""Encrypted operator checkpoints. This program never grants native authority."""

import argparse
from contextlib import ExitStack, closing
import hashlib
import io
import json
import os
from pathlib import Path
import re
import shutil
import sqlite3
import stat
import subprocess
import sys
import tempfile
import time
import uuid
import zipfile


FORMAT = "orchestra-native-checkpoint-v1"
STATES = ("running", "interrupted", "failed", "held", "waiting-owner")
REDACTED = {
    "credential": {"value": "{}"},
    "account": {"access_token": "", "refresh_token": "", "token_expiry": 0},
    "control_account": {"access_token": "", "refresh_token": "", "token_expiry": 0},
    "session_share": {"secret": ""},
}
PRESERVED = ("event", "event_sequence", "session", "session_message", "session_input", "session_context_epoch")
MAX_BYTES = 1024 * 1024 * 1024
RECEIPT_FIELDS = {"format", "checkpointID", "checkpointFile", "ciphertextSHA256", "ciphertextBytes", "ciphertextReadback", "decryptedReadback", "qualificationReceipt"}


class CheckpointError(Exception):
    pass


def digest(data):
    return hashlib.sha256(data).hexdigest()


def encode(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(",", ":")).encode()


def identifier(value):
    return '"' + value.replace('"', '""') + '"'


def age(arguments, data):
    executable = shutil.which("age")
    if executable is None:
        raise CheckpointError("age is required; no checkpoint was exported")
    result = subprocess.run([executable, *arguments], input=data, capture_output=True, timeout=120, check=False)
    if result.returncode:
        # age diagnostics can name private paths. Neither diagnostics nor payloads enter public logs.
        raise CheckpointError("age operation failed; check the authorized recipient or identity privately")
    return result.stdout


def existing_file(value, private=False):
    path = Path(value)
    if not path.is_absolute() or path.is_symlink() or not path.is_file():
        raise CheckpointError("an existing absolute regular file is required")
    if private and stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise CheckpointError("the identity file must be accessible only to its owner")
    return path


def existing_directory(value, private=False):
    path = Path(value)
    if not path.is_absolute() or path.is_symlink() or not path.is_dir():
        raise CheckpointError("an existing absolute destination directory is required")
    if private and stat.S_IMODE(path.stat().st_mode) & 0o077:
        raise CheckpointError("the plaintext restore directory must be accessible only to its owner")
    return path


def write_new(path, data):
    # The link publishes a fully fsynced file and refuses replacement, including symlink targets.
    temporary = None
    try:
        fd, temporary = tempfile.mkstemp(prefix=".checkpoint-", dir=path.parent)
        with os.fdopen(fd, "wb") as output:
            output.write(data)
            output.flush()
            os.fsync(output.fileno())
        os.link(temporary, path)
        directory = os.open(path.parent, os.O_RDONLY)
        try:
            os.fsync(directory)
        finally:
            os.close(directory)
    finally:
        if temporary is not None:
            os.unlink(temporary)


def tables(connection):
    return {row[0] for row in connection.execute("SELECT name FROM sqlite_master WHERE type = 'table'")}


def table_hash(connection, table):
    # Preserve TEXT values byte for byte: event.data is not parsed or rewritten.
    result = hashlib.sha256()
    for row in connection.execute(f"SELECT * FROM {identifier(table)} ORDER BY rowid"):
        normalized = [({"blob": item.hex()} if isinstance(item, bytes) else item) for item in row]
        result.update(encode(normalized) + b"\n")
    return result.hexdigest()


def integrity(connection):
    if list(connection.execute("PRAGMA integrity_check")) != [("ok",)]:
        raise CheckpointError("SQLite integrity verification failed")
    if connection.execute("PRAGMA foreign_key_check").fetchone() is not None:
        raise CheckpointError("SQLite foreign-key verification failed")


def copy_database(database):
    source = sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=5)
    copy = sqlite3.connect(":memory:")
    try:
        source.execute("PRAGMA query_only=ON")
        deadline = time.monotonic() + 60

        def progress(_status, _remaining, _total):
            if time.monotonic() > deadline:
                raise CheckpointError("SQLite backup did not finish; previous checkpoint remains authoritative")

        source.backup(copy, pages=1024, progress=progress, sleep=0.05)
        copy.execute("PRAGMA trusted_schema=OFF")
        return copy
    except BaseException:
        copy.close()
        raise
    finally:
        source.close()


def serialize_database(connection):
    image = connection.serialize()
    if len(image) < 100 or image[:16] != b"SQLite format 3\x00" or any(version not in (1, 2) for version in image[18:20]):
        raise CheckpointError("unsupported SQLite database image")
    # Online backup included committed WAL pages. deserialize requires a standalone rollback-format header.
    # SQLite documents this conversion: https://sqlite.org/c3ref/deserialize.html
    return image[:18] + b"\x01\x01" + image[20:]


def snapshot(copy, session_id, technical_state):
    if technical_state not in STATES:
        raise CheckpointError("invalid technical state; a checkpoint cannot declare qualification complete")
    copy.execute("PRAGMA secure_delete=ON")
    present = tables(copy)
    if not {"session", "event", "event_sequence"}.issubset(present):
        raise CheckpointError("the database does not contain native session and event tables")
    if copy.execute("SELECT 1 FROM session WHERE id = ?", (session_id,)).fetchone() is None:
        raise CheckpointError("the requested session is absent; no substitute session was created")
    protected = {name: table_hash(copy, name) for name in PRESERVED if name in present}
    redacted = []
    # Keep identity rows and foreign-key associations. '{}' is deliberately not a valid Credential.Value.
    for table in sorted(set(REDACTED) & present):
        columns = {row[1] for row in copy.execute(f"PRAGMA table_info({identifier(table)})")}
        for column, replacement in REDACTED[table].items():
            if column not in columns:
                continue
            copy.execute(f"UPDATE {identifier(table)} SET {identifier(column)} = ?", (replacement,))
            redacted.append(f"{table}.{column}")
    copy.commit()
    copy.execute("VACUUM")
    integrity(copy)
    if protected != {name: table_hash(copy, name) for name in protected}:
        raise CheckpointError("credential removal changed native history; checkpoint refused")
    head = copy.execute("SELECT seq FROM event_sequence WHERE aggregate_id = ?", (session_id,)).fetchone()
    image = serialize_database(copy)
    if len(image) > MAX_BYTES:
        raise CheckpointError("checkpoint exceeds the supported 1 GiB in-memory database size")
    manifest = {
        "format": FORMAT,
        "createdAt": int(time.time()),
        "sessionID": session_id,
        "lastSequence": head[0] if head else None,
        "technicalState": technical_state,
        "sqliteSHA256": digest(image),
        "sqliteBytes": len(image),
        "redactedCredentialColumns": redacted,
        "preservedTableHashes": protected,
        "nativeVerdict": None,
        "nativeVerdictSource": "read-existing-native-events-after-restore",
    }
    return image, manifest


def snapshot_authoring(copy):
    integrity(copy)
    present = tables(copy)
    if not {"documents", "versions", "scopes"}.issubset(present):
        raise CheckpointError("the companion database does not contain Relay authoring tables")
    image = serialize_database(copy)
    if len(image) > MAX_BYTES:
        raise CheckpointError("authoring checkpoint exceeds supported size")
    return image, {"sqliteSHA256": digest(image), "sqliteBytes": len(image), "tableHashes": {name: table_hash(copy, name) for name in sorted(present)}}


def save(database, authoring_database, destination, recipient, session_id, technical_state):
    destination = existing_directory(destination)
    if not re.fullmatch(r"age1[a-z0-9]{58}", recipient) or shutil.which("age") is None:
        raise CheckpointError("an authorized native age recipient and installed age are required")
    database = existing_file(database)
    authoring_database = existing_file(authoring_database)
    if database.samefile(authoring_database):
        raise CheckpointError("native and authoring databases must be distinct")
    with ExitStack() as acquired:
        with ExitStack() as monitored:
            monitors = [monitored.enter_context(closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=5)))
                        for path in (database, authoring_database)]
            versions = [connection.execute("PRAGMA data_version").fetchone()[0] for connection in monitors]
            copies = [acquired.enter_context(closing(copy_database(path))) for path in (database, authoring_database)]
            if versions != [connection.execute("PRAGMA data_version").fetchone()[0] for connection in monitors]:
                raise CheckpointError("database changed during paired acquisition; retry at a quiet stage boundary")
        # Only the consistent copies are processed below. Later source commits cannot
        # invalidate their acquired point in time or enlarge the required quiet window.
        image, manifest = snapshot(copies[0], session_id, technical_state)
        authoring, authoring_manifest = snapshot_authoring(copies[1])
    manifest["authoring"] = authoring_manifest
    manifest["pairedAcquisition"] = "no-committed-source-change-during-acquisition"
    bundle = io.BytesIO()
    with zipfile.ZipFile(bundle, "w", compression=zipfile.ZIP_STORED) as archive:
        archive.writestr("manifest.json", encode(manifest))
        archive.writestr("orchestra.sqlite", image)
        archive.writestr("authoring.sqlite3", authoring)
    ciphertext = age(["--encrypt", "--recipient", recipient], bundle.getvalue())
    checkpoint_id = uuid.uuid4().hex
    filename = f"checkpoint-{checkpoint_id}.age"
    output = destination / filename
    write_new(output, ciphertext)
    if digest(output.read_bytes()) != digest(ciphertext):
        raise CheckpointError("ciphertext readback failed; checkpoint has no acceptance receipt")
    receipt = {
        "format": FORMAT,
        "checkpointID": checkpoint_id,
        "checkpointFile": filename,
        "ciphertextSHA256": digest(ciphertext),
        "ciphertextBytes": len(ciphertext),
        "ciphertextReadback": True,
        "decryptedReadback": False,
        "qualificationReceipt": False,
    }
    write_new(destination / f"checkpoint-{checkpoint_id}.receipt.json", encode(receipt) + b"\n")
    return receipt


def readback(checkpoint, receipt_path, identity_file):
    checkpoint = existing_file(checkpoint)
    receipt = json.loads(existing_file(receipt_path).read_bytes())
    identity = existing_file(identity_file, private=True)
    if not isinstance(receipt, dict) or set(receipt) != RECEIPT_FIELDS:
        raise CheckpointError("unexpected checkpoint receipt fields")
    if receipt.get("ciphertextReadback") is not True or receipt.get("decryptedReadback") is not False:
        raise CheckpointError("invalid checkpoint readback flags")
    if not isinstance(receipt.get("checkpointID"), str) or not re.fullmatch(r"[a-f0-9]{32}", receipt["checkpointID"]):
        raise CheckpointError("invalid checkpoint identifier")
    if checkpoint.name != f"checkpoint-{receipt['checkpointID']}.age":
        raise CheckpointError("invalid checkpoint filename")
    if checkpoint.stat().st_size > 2 * MAX_BYTES + 16 * 1024 * 1024:
        raise CheckpointError("encrypted checkpoint exceeds supported size")
    ciphertext = checkpoint.read_bytes()
    if receipt.get("format") != FORMAT or receipt.get("qualificationReceipt") is not False:
        raise CheckpointError("invalid checkpoint receipt")
    if receipt.get("checkpointFile") != checkpoint.name:
        raise CheckpointError("checkpoint receipt names a different encrypted file")
    if receipt.get("ciphertextSHA256") != digest(ciphertext) or receipt.get("ciphertextBytes") != len(ciphertext):
        raise CheckpointError("encrypted checkpoint hash or length mismatch")
    plain = age(["--decrypt", "--identity", str(identity)], ciphertext)
    with zipfile.ZipFile(io.BytesIO(plain)) as archive:
        entries = archive.infolist()
        if len(entries) != 3 or {entry.filename for entry in entries} != {"manifest.json", "orchestra.sqlite", "authoring.sqlite3"}:
            raise CheckpointError("unexpected encrypted checkpoint members")
        if any(entry.compress_type != zipfile.ZIP_STORED for entry in entries):
            raise CheckpointError("unsupported checkpoint compression")
        if any(entry.file_size > MAX_BYTES for entry in entries):
            raise CheckpointError("checkpoint exceeds supported size")
        manifest = json.loads(archive.read("manifest.json"))
        image = archive.read("orchestra.sqlite")
        authoring = archive.read("authoring.sqlite3")
    if manifest.get("format") != FORMAT or manifest.get("technicalState") not in STATES:
        raise CheckpointError("invalid private checkpoint manifest")
    if manifest.get("pairedAcquisition") != "no-committed-source-change-during-acquisition":
        raise CheckpointError("paired database acquisition was not verified")
    if manifest.get("nativeVerdict") is not None:
        raise CheckpointError("checkpoint metadata cannot manufacture a native verdict")
    if manifest.get("sqliteSHA256") != digest(image) or manifest.get("sqliteBytes") != len(image):
        raise CheckpointError("SQLite checkpoint hash or length mismatch")
    if manifest.get("authoring", {}).get("sqliteSHA256") != digest(authoring) or manifest.get("authoring", {}).get("sqliteBytes") != len(authoring):
        raise CheckpointError("Relay authoring checkpoint hash or length mismatch")
    connection = sqlite3.connect(":memory:")
    try:
        connection.deserialize(image)
        connection.execute("PRAGMA trusted_schema=OFF")
        integrity(connection)
        present = tables(connection)
        redacted = []
        for name in sorted(set(REDACTED) & present):
            columns = {row[1] for row in connection.execute(f"PRAGMA table_info({identifier(name)})")}
            for column, replacement in REDACTED[name].items():
                if column not in columns:
                    continue
                if connection.execute(f"SELECT 1 FROM {identifier(name)} WHERE {identifier(column)} IS NOT ? LIMIT 1", (replacement,)).fetchone() is not None:
                    raise CheckpointError("checkpoint still contains a credential value")
                redacted.append(f"{name}.{column}")
        if redacted != manifest.get("redactedCredentialColumns"):
            raise CheckpointError("credential exclusion manifest mismatch")
        protected = {name: table_hash(connection, name) for name in PRESERVED if name in present}
        if protected != manifest.get("preservedTableHashes"):
            raise CheckpointError("native history readback mismatch")
        if connection.execute("SELECT 1 FROM session WHERE id = ?", (manifest.get("sessionID"),)).fetchone() is None:
            raise CheckpointError("checkpoint session readback failed")
        head = connection.execute("SELECT seq FROM event_sequence WHERE aggregate_id = ?", (manifest["sessionID"],)).fetchone()
        if (head[0] if head else None) != manifest.get("lastSequence"):
            raise CheckpointError("checkpoint sequence readback failed")
    finally:
        connection.close()
    connection = sqlite3.connect(":memory:")
    try:
        connection.deserialize(authoring)
        connection.execute("PRAGMA trusted_schema=OFF")
        integrity(connection)
        present = tables(connection)
        if not {"documents", "versions", "scopes"}.issubset(present):
            raise CheckpointError("Relay authoring tables are missing at readback")
        if {name: table_hash(connection, name) for name in sorted(present)} != manifest["authoring"].get("tableHashes"):
            raise CheckpointError("Relay authoring history readback mismatch")
    finally:
        connection.close()
    return receipt, manifest, image, authoring


def verify(checkpoint, receipt_path, identity_file):
    receipt, _manifest, _image, _authoring = readback(checkpoint, receipt_path, identity_file)
    return {**receipt, "decryptedReadback": True, "sqliteIntegrity": "ok"}


def restore(checkpoint, receipt_path, identity_file, output, authoring_output):
    targets = []
    for target in (Path(output), Path(authoring_output)):
        if not target.is_absolute() or target.exists() or target.is_symlink():
            raise CheckpointError("restore requires new absolute database paths")
        # A symlink above the immediate parent can otherwise hide a Git working tree.
        target = existing_directory(target.parent, private=True).resolve(strict=True) / target.name
        if any((parent / ".git").exists() for parent in target.parents):
            raise CheckpointError("plaintext restoration inside a Git working tree is forbidden")
        targets.append(target)
    if targets[0] == targets[1]:
        raise CheckpointError("restoration needs two distinct database paths")
    receipt, _manifest, image, authoring = readback(checkpoint, receipt_path, identity_file)
    created = []
    try:
        for target, content in zip(targets, (image, authoring)):
            write_new(target, content)
            created.append(target)
            if digest(target.read_bytes()) != digest(content):
                raise CheckpointError("restored database readback failed")
    except BaseException:
        for target in created:
            target.unlink()
        raise
    return {**receipt, "decryptedReadback": True, "sqliteIntegrity": "ok", "restored": True, "providerExecutionStarted": False}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_subparsers(dest="operation", required=True)
    save_parser = actions.add_parser("save")
    for name in ("database", "authoring-database", "destination", "recipient", "session-id"):
        save_parser.add_argument(f"--{name}", required=True)
    save_parser.add_argument("--technical-state", choices=STATES, required=True)
    for operation in ("verify", "restore"):
        command = actions.add_parser(operation)
        for name in ("checkpoint", "receipt", "identity-file"):
            command.add_argument(f"--{name}", required=True)
        if operation == "restore":
            command.add_argument("--output", required=True)
            command.add_argument("--authoring-output", required=True)
    args = parser.parse_args()
    try:
        if args.operation == "save":
            result = save(args.database, args.authoring_database, args.destination, args.recipient, args.session_id, args.technical_state)
        elif args.operation == "verify":
            result = verify(args.checkpoint, args.receipt, args.identity_file)
        else:
            result = restore(args.checkpoint, args.receipt, args.identity_file, args.output, args.authoring_output)
        print(json.dumps({"ok": True, **result}, separators=(",", ":")))
        return 0
    except CheckpointError as error:
        print(json.dumps({"ok": False, "error": str(error)}, separators=(",", ":")), file=sys.stderr)
        return 2
    except (OSError, sqlite3.Error, subprocess.SubprocessError, ValueError, zipfile.BadZipFile, KeyError, TypeError):
        print('{"ok":false,"error":"checkpoint operation failed; inspect the private source and custody configuration"}', file=sys.stderr)
        return 2


if __name__ == "__main__":
    sys.exit(main())
