#!/usr/bin/env python3
"""Verify or restore the exact d327 checkpoint format using private file streams."""
import argparse
from contextlib import closing, contextmanager
import hashlib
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
import types
import zipfile

sys.dont_write_bytecode = True
D327_SOURCE_SHA256 = '9bf491fe5ab0038ee3826abda6df2332a884d86adada1e303d947529388e6986'
AGE_TIMEOUT_SECONDS = 120
BLOCK_BYTES = 1024 * 1024
PROVENANCE_SCHEMA = 'sol-checkpoint-stream-readback-r15'


class CheckpointError(Exception):
    pass


def need(condition, message):
    if not condition:
        raise CheckpointError(message)


def digest(stream):
    return hashlib.file_digest(stream, 'sha256').hexdigest()


def exact_d327(path):
    path = Path(path)
    need(path.is_absolute() and path.resolve(strict=True) == path and path.is_file(),
         'A physical, absolute d327 source file is required')
    raw = path.read_bytes()
    need(hashlib.sha256(raw).hexdigest() == D327_SOURCE_SHA256, 'The original qualified d327 source differs')
    entry = types.ModuleType('exact_d327_checkpoint')
    entry.__file__ = str(path)
    exec(compile(raw, str(path), 'exec'), entry.__dict__)
    return entry


def private_directory(original, path):
    path = original.existing_directory(path, private=True).resolve(strict=True)
    need(not any((parent / '.git').exists() for parent in (path, *path.parents)),
         'Plaintext restoration inside a Git working tree is forbidden')
    return path


def ciphertext_fields(handle):
    before = os.fstat(handle.fileno())
    handle.seek(0)
    value = digest(handle)
    after = os.fstat(handle.fileno())
    fields = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns')
    need(all(getattr(before, key) == getattr(after, key) for key in fields),
         'Encrypted checkpoint changed during readback')
    return before, value


def decrypt(original, checkpoint, receipt, identity, plaintext):
    executable = shutil.which('age')
    need(executable is not None, 'age is required to verify this checkpoint')
    fd = os.open(checkpoint, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK)
    with os.fdopen(fd, 'rb') as source, plaintext.open('xb') as output:
        first = os.fstat(source.fileno())
        need(stat.S_ISREG(first.st_mode) and first.st_size <= 2 * original.MAX_BYTES + 16 * 1024 * 1024,
             'Encrypted checkpoint exceeds supported size')
        before, value = ciphertext_fields(source)
        need(receipt['ciphertextSHA256'] == value and receipt['ciphertextBytes'] == before.st_size,
             'Encrypted checkpoint hash or length mismatch')
        source.seek(0)
        result = subprocess.run([executable, '--decrypt', '--identity', str(identity)], stdin=source, stdout=output,
                                stderr=subprocess.DEVNULL, timeout=AGE_TIMEOUT_SECONDS, check=False)
        need(result.returncode == 0, 'Age operation failed. Check the authorized identity privately.')
        output.flush()
        fields = ('st_dev', 'st_ino', 'st_mode', 'st_size', 'st_mtime_ns', 'st_ctime_ns')
        actual = os.fstat(source.fileno())
        current = checkpoint.lstat()
        need(all(getattr(before, key) == getattr(actual, key) == getattr(current, key) for key in fields),
             'Original encrypted checkpoint changed during decrypt')
        need(output.tell() <= 2 * original.MAX_BYTES + 16 * 1024 * 1024, 'Decrypted checkpoint exceeds supported size')


def stream_member(archive, name, destination):
    checksum = hashlib.sha256()
    total = 0
    with archive.open(name, 'r') as incoming, destination.open('xb') as output:
        while block := incoming.read(BLOCK_BYTES):
            total += len(block)
            need(total <= archive.getinfo(name).file_size, 'Checkpoint member exceeds its declared length')
            checksum.update(block)
            output.write(block)
        output.flush()
    need(total == archive.getinfo(name).file_size, 'Checkpoint member length differs')
    return {'bytes': total, 'sha256': checksum.hexdigest()}


def readonly_database(path):
    connection = sqlite3.connect(path.as_uri() + '?mode=ro&immutable=1', uri=True)
    connection.execute('PRAGMA query_only=ON')
    connection.execute('PRAGMA trusted_schema=OFF')
    return connection


def verify_native(original, path, manifest):
    with closing(readonly_database(path)) as connection:
        original.integrity(connection)
        present = original.tables(connection)
        redacted = []
        for table in sorted(set(original.REDACTED) & present):
            columns = {row[1] for row in connection.execute(f'PRAGMA table_info({original.identifier(table)})')}
            for column, replacement in original.REDACTED[table].items():
                if column not in columns:
                    continue
                select = f'SELECT 1 FROM {original.identifier(table)} WHERE {original.identifier(column)} IS NOT ? LIMIT 1'
                need(connection.execute(select, (replacement,)).fetchone() is None,
                     'Checkpoint still contains a credential value')
                redacted.append(f'{table}.{column}')
        need(redacted == manifest.get('redactedCredentialColumns'), 'Credential exclusion manifest mismatch')
        need({name: original.table_hash(connection, name) for name in original.PRESERVED if name in present}
             == manifest.get('preservedTableHashes'), 'Native history readback mismatch')
        need(connection.execute('SELECT 1 FROM session WHERE id = ?', (manifest.get('sessionID'),)).fetchone() is not None,
             'Checkpoint session readback failed')
        head = connection.execute('SELECT seq FROM event_sequence WHERE aggregate_id = ?', (manifest['sessionID'],)).fetchone()
        need((head[0] if head else None) == manifest.get('lastSequence'), 'Checkpoint sequence readback failed')


def verify_authoring(original, path, manifest):
    with closing(readonly_database(path)) as connection:
        original.integrity(connection)
        present = original.tables(connection)
        need({'documents', 'versions', 'scopes'}.issubset(present), 'Relay authoring tables are missing at readback')
        need({name: original.table_hash(connection, name) for name in sorted(present)}
             == manifest['authoring'].get('tableHashes'), 'Relay authoring history readback mismatch')


@contextmanager
def readback(original, checkpoint, receipt_path, identity_file, workspace):
    checkpoint = original.existing_file(checkpoint)
    receipt = json.loads(original.existing_file(receipt_path).read_bytes())
    identity = original.existing_file(identity_file, private=True)
    need(isinstance(receipt, dict) and set(receipt) == original.RECEIPT_FIELDS, 'Unexpected checkpoint receipt fields')
    need(receipt['ciphertextReadback'] is True and receipt['decryptedReadback'] is False, 'Invalid checkpoint readback flags')
    identity_id = receipt['checkpointID']
    need(isinstance(identity_id, str) and re.fullmatch('[a-f0-9]{32}', identity_id)
         and checkpoint.name == f'checkpoint-{identity_id}.age', 'Invalid checkpoint identifier or filename')
    need(receipt['format'] == original.FORMAT and receipt['qualificationReceipt'] is False
         and receipt['checkpointFile'] == checkpoint.name, 'Invalid checkpoint receipt')
    with tempfile.TemporaryDirectory(prefix='.stream-checkpoint-', dir=workspace) as staging:
        work = Path(staging)
        plaintext = work / 'checkpoint.zip'
        decrypt(original, checkpoint, receipt, identity, plaintext)
        orchestra = work / 'orchestra.sqlite'
        authoring = work / 'authoring.sqlite3'
        with zipfile.ZipFile(plaintext) as archive:
            entries = archive.infolist()
            need(len(entries) == 3 and {entry.filename for entry in entries}
                 == {'manifest.json', 'orchestra.sqlite', 'authoring.sqlite3'}, 'Unexpected encrypted checkpoint members')
            need(all(entry.compress_type == zipfile.ZIP_STORED for entry in entries), 'Unsupported checkpoint compression')
            need(all(entry.file_size <= original.MAX_BYTES for entry in entries), 'Checkpoint exceeds supported size')
            manifest_raw = archive.read('manifest.json')
            manifest = json.loads(manifest_raw)
            image = stream_member(archive, orchestra.name, orchestra)
            authoring_image = stream_member(archive, authoring.name, authoring)
        need(manifest.get('format') == original.FORMAT and manifest.get('technicalState') in original.STATES,
             'Invalid private checkpoint manifest')
        need(manifest.get('pairedAcquisition') == 'no-committed-source-change-during-acquisition',
             'Paired database acquisition was not verified')
        need(manifest.get('nativeVerdict') is None, 'Checkpoint metadata cannot manufacture a native verdict')
        need((manifest.get('sqliteSHA256'), manifest.get('sqliteBytes')) == (image['sha256'], image['bytes']),
             'SQLite checkpoint hash or length mismatch')
        companion = manifest.get('authoring', {})
        need((companion.get('sqliteSHA256'), companion.get('sqliteBytes'))
             == (authoring_image['sha256'], authoring_image['bytes']), 'Relay authoring checkpoint hash or length mismatch')
        verify_native(original, orchestra, manifest)
        verify_authoring(original, authoring, manifest)
        provenance = {'schema': PROVENANCE_SCHEMA, 'sourceCheckpointID': identity_id,
                      'originalOperatorSHA256': D327_SOURCE_SHA256,
                      'streamingOperatorSHA256': hashlib.sha256(Path(__file__).read_bytes()).hexdigest(),
                      'originalAgeTimeoutSeconds': AGE_TIMEOUT_SECONDS,
                      'ciphertext': {'bytes': receipt['ciphertextBytes'], 'sha256': receipt['ciphertextSHA256']},
                      'checkpointManifestSHA256': hashlib.sha256(manifest_raw).hexdigest(),
                      'pairedFiles': {orchestra.name: image, authoring.name: authoring_image},
                      'databaseOpenedReadOnly': True, 'providerExecutionStarted': False,
                      'nativeExecutionAuthorityCreated': False}
        yield receipt, provenance, (orchestra, authoring)


def new_target(original, path):
    target = Path(path)
    need(target.is_absolute() and not os.path.lexists(target), 'Restoration requires a new absolute output')
    return private_directory(original, target.parent) / target.name


def publish(source, target, pin):
    fd, temporary = tempfile.mkstemp(prefix='.checkpoint-stream-', dir=target.parent)
    try:
        with os.fdopen(fd, 'wb') as output, source.open('rb') as incoming:
            shutil.copyfileobj(incoming, output, length=BLOCK_BYTES)
            output.flush()
            os.fsync(output.fileno())
        os.link(temporary, target)
        try:
            with target.open('rb') as readback:
                need(target.stat().st_size == pin['bytes'] and digest(readback) == pin['sha256'],
                     'Restored database readback failed')
            directory = os.open(target.parent, os.O_RDONLY | os.O_DIRECTORY)
            try:
                os.fsync(directory)
            finally:
                os.close(directory)
        except BaseException:
            target.unlink()
            raise
    finally:
        os.unlink(temporary)


def operate(args):
    original = exact_d327(args.original_operator)
    try:
        return verified_operation(original, args)
    except original.CheckpointError as error:
        raise CheckpointError(str(error)) from None


def verified_operation(original, args):
    workspace = private_directory(original, args.work_directory)
    provenance_output = new_target(original, args.provenance_output)
    targets = () if args.operation == 'verify' else (
        new_target(original, args.output), new_target(original, args.authoring_output))
    need(len({provenance_output, *targets}) == len(targets) + 1, 'Distinct new private output paths required')
    with readback(original, args.checkpoint, args.receipt, args.identity_file, workspace) as (receipt, provenance, sources):
        created = []
        try:
            for source, target in zip(sources, targets):
                publish(source, target, provenance['pairedFiles'][source.name])
                created.append(target)
            provenance['operation'] = args.operation
            raw = original.encode(provenance) + b'\n'
            staged = sources[0].parent / 'provenance.json'
            with staged.open('xb') as output:
                output.write(raw)
            publish(staged, provenance_output, {'bytes': len(raw), 'sha256': hashlib.sha256(raw).hexdigest()})
        except BaseException:
            for target in created:
                target.unlink()
            raise
    result = {**receipt, 'decryptedReadback': True, 'sqliteIntegrity': 'ok'}
    if args.operation == 'restore':
        result.update(restored=True, providerExecutionStarted=False)
    return result


def main():
    cli = argparse.ArgumentParser(description=__doc__)
    modes = cli.add_subparsers(dest='operation', required=True)
    for name in ('verify', 'restore'):
        mode = modes.add_parser(name)
        for argument in ('original-operator', 'work-directory', 'checkpoint', 'receipt', 'identity-file', 'provenance-output'):
            mode.add_argument('--' + argument, type=Path, required=True)
        if name == 'restore':
            mode.add_argument('--output', type=Path, required=True)
            mode.add_argument('--authoring-output', type=Path, required=True)
    args = cli.parse_args()
    os.umask(0o077)
    try:
        print(json.dumps({'ok': True, **operate(args)}, separators=(',', ':')))
    except CheckpointError as error:
        print(json.dumps({'ok': False, 'error': str(error)}, separators=(',', ':')), file=sys.stderr)
        return 2
    except subprocess.TimeoutExpired:
        print('{"ok":false,"error":"age exceeded the original 120-second timeout"}', file=sys.stderr)
        return 2
    except (OSError, sqlite3.Error, subprocess.SubprocessError, ValueError, zipfile.BadZipFile, KeyError, TypeError,
            AttributeError):
        print('{"ok":false,"error":"checkpoint operation failed; inspect private custody inputs"}', file=sys.stderr)
        return 2
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
