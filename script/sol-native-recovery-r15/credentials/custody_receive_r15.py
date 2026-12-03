"""Receive one qualified checkpoint with one full read of the durable ciphertext."""
import contextlib
import hashlib
import json
import os
from pathlib import PurePosixPath
import shlex
import stat
import time
import uuid


def inode(info):
    return info.st_dev, info.st_ino


def identity(info):
    return (*inode(info), info.st_uid, info.st_gid, info.st_mode, info.st_size,
            info.st_mtime_ns, info.st_ctime_ns, info.st_nlink)


def file_state(module, directory_fd, name, stream, size, links=1):
    held = os.fstat(stream.fileno())
    named = os.stat(name, dir_fd=directory_fd, follow_symlinks=False)
    if (not stat.S_ISREG(held.st_mode) or held.st_uid != os.getuid()
            or stat.S_IMODE(held.st_mode) != 0o600 or held.st_nlink != links
            or held.st_size != size or identity(held) != identity(named)):
        raise module.OperatorError('local_file_refused')
    return held


def measure(module, directory_fd, name, stream, receipt):
    size = receipt['ciphertextBytes']
    before = file_state(module, directory_fd, name, stream, size)
    stream.seek(0)
    digest = hashlib.sha256()
    count = 0
    while block := stream.read(1024 * 1024):
        count += len(block)
        if count > size:
            raise module.OperatorError('ciphertext_rejected')
        digest.update(block)
    after = file_state(module, directory_fd, name, stream, size)
    if identity(after) != identity(before) or count != size:
        raise module.OperatorError('ciphertext_rejected')
    return after, digest.hexdigest()


@contextlib.contextmanager
def timed(stages, name):
    start = time.monotonic_ns()
    try:
        yield
    finally:
        stages[name] = (time.monotonic_ns() - start) // 1_000_000


def unlink_owned(module, directory_fd, name, expected_inode):
    named = os.stat(name, dir_fd=directory_fd, follow_symlinks=False)
    if inode(named) != expected_inode:
        raise module.OperatorError('local_file_refused')
    os.unlink(name, dir_fd=directory_fd)


def transfer(module, args, directory_fd, local, remote, receipt, resources, stages):
    name = '.checkpoint-' + uuid.uuid4().hex
    temporary_fd = os.open(name, os.O_RDWR | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600, dir_fd=directory_fd)
    stream = resources.enter_context(os.fdopen(temporary_fd, 'w+b'))
    expected_inode = inode(os.fstat(stream.fileno()))
    published = False
    try:
        with timed(stages, 'ciphertextTransport'):
            module.helper(args, shlex.join(['cat', '--', str(remote / local.name)]), stream)
        with timed(stages, 'ciphertextFullSync'):
            module.flush_file(stream)
        with timed(stages, 'ciphertextPublication'):
            file_state(module, directory_fd, name, stream, receipt['ciphertextBytes'])
            os.link(name, local.name, src_dir_fd=directory_fd, dst_dir_fd=directory_fd, follow_symlinks=False)
            published = True
            file_state(module, directory_fd, local.name, stream, receipt['ciphertextBytes'], links=2)
    finally:
        unlink_owned(module, directory_fd, name, expected_inode)
        if published:
            with timed(stages, 'ciphertextDirectorySync'):
                os.fsync(directory_fd)
    return stream


def directory_state(module, directory, directory_fd):
    held = os.fstat(directory_fd)
    if (directory.resolve(strict=True) != directory or not stat.S_ISDIR(held.st_mode)
            or held.st_uid != os.getuid() or stat.S_IMODE(held.st_mode) != 0o700
            or inode(directory.lstat()) != inode(held)):
        raise module.OperatorError('local_file_refused')


def require_verified_file(module, directory_fd, name, stream, verified):
    current = file_state(module, directory_fd, name, stream, verified.st_size)
    if identity(current) != identity(verified):
        raise module.OperatorError('local_file_refused')


def receive(module, args, receipt, report_timing):
    stages = {}
    identifier = receipt['checkpointID']
    receipt_name = f'checkpoint-{identifier}.receipt.json'
    remote = PurePosixPath(args.remote_root) / 'checkpoint-out'
    local = args.directory / receipt['checkpointFile']
    with timed(stages, 'receiptTransport'):
        downloaded = module.helper(args, shlex.join(['cat', '--', str(remote / receipt_name)]))
        if module.validate_receipt(json.loads(downloaded)) != receipt:
            raise module.OperatorError('receipt_rejected')
    with contextlib.ExitStack() as resources:
        directory_fd = os.open(args.directory, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
        resources.callback(os.close, directory_fd)
        directory_state(module, args.directory, directory_fd)
        reused = os.path.lexists(local)
        if reused:
            fd = os.open(local.name, os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK, dir_fd=directory_fd)
            stream = resources.enter_context(os.fdopen(fd, 'rb'))
        else:
            stream = transfer(module, args, directory_fd, local, remote, receipt, resources, stages)
        # Use only the canonical single-link file after the changes to ctime
        # from publication. Keep its complete identity through the remote ACK.
        with timed(stages, 'ciphertextReadback'):
            verified, digest = measure(module, directory_fd, local.name, stream, receipt)
        if digest != receipt['ciphertextSHA256']:
            if not reused:
                directory_state(module, args.directory, directory_fd)
                require_verified_file(module, directory_fd, local.name, stream, verified)
                os.unlink(local.name, dir_fd=directory_fd)
                os.fsync(directory_fd)
            raise module.OperatorError('ciphertext_rejected')
        with timed(stages, 'localReceiptAndAck'):
            directory_state(module, args.directory, directory_fd)
            module.write_new(args.directory / receipt_name, downloaded)
            if (args.directory / receipt_name).read_bytes() != downloaded:
                raise module.OperatorError('receipt_readback_failed')
            os.fsync(directory_fd)
            ack = {'format': 'orchestra-checkpoint-custody-v1', 'checkpointID': identifier,
                   'ciphertextSHA256': receipt['ciphertextSHA256'], 'ciphertextBytes': receipt['ciphertextBytes'],
                   'operatorFilesDurable': True}
            require_verified_file(module, directory_fd, local.name, stream, verified)
            module.write_new(args.directory / f'checkpoint-{identifier}.local-ack.json', module.encode(ack))
        report_timing({'stageMilliseconds': stages, 'reusedCiphertext': reused, 'verifiedCiphertextPasses': 1})
        command = shlex.join(['python3', '-c', module.REMOTE_ACK, args.remote_root, module.encode(ack).decode().strip()])
        directory_state(module, args.directory, directory_fd)
        require_verified_file(module, directory_fd, local.name, stream, verified)
        response = json.loads(module.helper(args, command))
        if response != {'ok': True, 'checkpointID': identifier}:
            raise module.OperatorError('remote_ack_retry')
