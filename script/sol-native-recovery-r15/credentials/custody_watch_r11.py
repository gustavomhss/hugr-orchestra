#!/usr/bin/env python3
"""New-host-only cadence and evidence wrapper over the immutable qualified watcher."""
import sys
sys.dont_write_bytecode = True
import argparse
import os
from pathlib import Path
import stat
import subprocess
import time
import uuid
import custody_common_r11 as c
import custody_receive_r15
import custody_scheduler_r15


def main():
    os.umask(0o077)
    parser = argparse.ArgumentParser(add_help=False)
    parser.add_argument('--source-manifest-sha256', required=True)
    parser.add_argument('--binding', required=True, type=Path)
    parser.add_argument('--binding-sha256', required=True)
    options, remaining = parser.parse_known_args()
    binding, mapping = c.load_binding(options.binding, options.binding_sha256, options.source_manifest_sha256)
    out = c.private_directory(binding['outputDirectory'])
    diagnostics = out / 'transport-diagnostics'
    c.need(not diagnostics.exists(), 'Diagnostics already exist; automatic restart refused')
    c.save_new(out / 'watcher-execution-started-r11.json', {'schema': 'sol-custody-start-r11', 'startedAt': c.now(),
               'pid': os.getpid(), 'executionHost': binding['executionHost'], 'bindingSHA256': options.binding_sha256,
               'sourceManifestSHA256': options.source_manifest_sha256, 'automaticRestart': False})
    diagnostics.mkdir(mode=0o700, exist_ok=False); c.sync_directory(out)
    module = c.qualified(binding)
    original_arguments = module.arguments
    sys.argv = [sys.argv[0], *remaining]

    def arguments():
        args = original_arguments()
        c.need(args.ssh_helper == c.PACKAGE / 'custody_ssh_r11.py' and os.access(args.ssh_helper, os.X_OK)
               and args.directory == Path(binding['checkpointDirectory'])
               and args.run_id == str(binding['executionHost']['runID'])
               and args.remote_root == c.REMOTE_ROOT and args.project_id == c.PROJECT and args.session_id == c.SESSION
               and args.checkpoint_operator_relative == 'operator/sol-native-checkpoint.py'
               and args.technical_state == 'running' and not args.once
               and args.interval_seconds == c.INTERVAL and args.max_runtime_seconds == c.LIFETIME
               and args.max_consecutive_failures == c.MAX_FAILURES, 'Actual watcher arguments differ')
        return args
    module.arguments = arguments
    os.environ['SOL_CUSTODY_R11_BINDING'] = str(options.binding)
    os.environ['SOL_CUSTODY_R11_BINDING_SHA256'] = options.binding_sha256
    os.environ['SOL_CUSTODY_R11_MANIFEST_SHA256'] = options.source_manifest_sha256
    original_helper = module.helper

    def helper(args, command, output=None, operation='remote'):
        phase, identifier = c.classify_command(command, binding, module)
        operation_id = uuid.uuid4().hex
        c.save_new(diagnostics / (operation_id + '.request.json'), {'schema': 'sol-custody-operation-request-r11',
                   'executionHost': binding['executionHost'], 'operationID': operation_id,
                   'phase': phase, 'checkpointID': identifier, 'bindingSHA256': options.binding_sha256})
        os.environ['SOL_CUSTODY_R11_OPERATION_ID'] = operation_id
        started = c.now(); clock = time.monotonic(); status = 'operator_exception'
        try:
            result = original_helper(args, command, output, operation)
            status = 'success'
            return result
        except module.OperatorError as error:
            # The qualified exception has a fixed public status, never subprocess stderr.
            status = str(error)
            if status not in ('ssh_transport_retry', 'checkpoint_capture_retry', 'remote_operation_retry', 'response_rejected'):
                status = 'operator_exception'
            raise
        except subprocess.TimeoutExpired:
            status = 'operation_timeout'
            raise
        finally:
            stderr = diagnostics / (operation_id + '.stderr.private.log')
            count = None; checksum = None
            if stderr.exists():
                c.regular(stderr, True)
                count = stderr.stat().st_size; checksum = c.digest(stderr, True)
            observed = c.safe_observation(phase=phase, checkpoint_id=identifier, status=status,
                         started_at=started, finished_at=c.now(), elapsed_ms=round((time.monotonic()-clock)*1000),
                         stderr_file=stderr.name, stderr_bytes=count, stderr_sha256=checksum)
            observed.update(operationID=operation_id, executionHost=binding['executionHost'],
                            bindingSHA256=options.binding_sha256, routeSHA256=binding['routeSHA256'])
            c.save_new(diagnostics / (operation_id + '.finished.json'), observed)
            print(c.encode(observed).decode().strip(), flush=True)
            os.environ.pop('SOL_CUSTODY_R11_OPERATION_ID', None)
    module.helper = helper

    def durable_record(args, receipt):
        identifier = receipt['checkpointID']; cipher = args.directory / receipt['checkpointFile']
        module.verify_ciphertext(cipher, receipt)
        ack = c.parse(c.regular(args.directory / ('checkpoint-' + identifier + '.local-ack.json'), True).read_bytes())
        c.need(ack == {'format': 'orchestra-checkpoint-custody-v1', 'checkpointID': identifier,
                       'ciphertextSHA256': receipt['ciphertextSHA256'], 'ciphertextBytes': receipt['ciphertextBytes'],
                       'operatorFilesDurable': True}, 'Durable local record differs')
        c.need(module.validate_receipt(c.parse(c.regular(args.directory / ('checkpoint-' + identifier + '.receipt.json'), True).read_bytes())) == receipt,
               'Durable receipt differs')
        path = args.directory / ('capture-completed-' + identifier + '.json')
        if path.exists():
            value = c.parse(c.regular(path, True).read_bytes())
            c.need(value['receipt'] == receipt and value['bindingSHA256'] == options.binding_sha256, 'Capture ledger differs')
            return value
        value = {'schema': 'sol-own-durable-capture-r11', 'completedAt': c.now(),
                 'executionHost': binding['executionHost'], 'bindingSHA256': options.binding_sha256,
                 'receipt': receipt, 'qualifiedRemoteAckSucceeded': True,
                 'sourceCheckpoint': binding['sourceCheckpoint'], 'newHostBaselineArtifact': binding['newHostBaselineArtifact']}
        c.save_new(path, value)
        return value

    def prune(args):
        records = []
        for path in args.directory.glob('capture-completed-*.json'):
            value = c.parse(c.regular(path, True).read_bytes())
            c.need(value['schema'] == 'sol-own-durable-capture-r11' and value['executionHost'] == binding['executionHost']
                   and value['bindingSHA256'] == options.binding_sha256 and value['qualifiedRemoteAckSucceeded'] is True,
                   'Own retention ledger differs')
            receipt = module.validate_receipt(value['receipt'])
            c.need(path.name == 'capture-completed-' + receipt['checkpointID'] + '.json', 'Capture filename differs')
            records.append(value)
        records.sort(key=lambda value: value['completedAt'])
        if len(records) <= 2:
            return
        for value in records[-2:]:
            durable_record(args, value['receipt'])
        retained = [value['receipt']['checkpointID'] for value in records[-2:]]
        for value in records[:-2]:
            receipt = value['receipt']; identifier = receipt['checkpointID']; cipher = args.directory / receipt['checkpointFile']
            audit = args.directory / ('retention-pruned-' + identifier + '.json')
            if not cipher.exists():
                previous = c.parse(c.regular(audit, True).read_bytes())
                c.need(previous['checkpointID'] == identifier and previous['ciphertextSHA256'] == receipt['ciphertextSHA256'], 'Missing ciphertext lacks retention proof')
                continue
            info = c.regular(cipher, True).stat(); durable_record(args, receipt)
            proof = {'schema': 'sol-own-ciphertext-retention-r11', 'executionHost': binding['executionHost'],
                     'checkpointID': identifier, 'ciphertextSHA256': receipt['ciphertextSHA256'],
                     'retainedNewerCheckpointIDs': retained, 'createdAt': c.now(),
                     'sourceBaselineFinalAndEvidencePreserved': True}
            c.save_new(args.directory / ('retention-intent-' + identifier + '.json'), proof)
            current = cipher.lstat()
            c.need((current.st_ino, current.st_dev) == (info.st_ino, info.st_dev)
                   and stat.S_ISREG(current.st_mode), 'Ciphertext changed before retention')
            cipher.unlink(); module.flush_directory(args.directory); c.save_new(audit, proof)

    def receive(args, receipt):
        operation_id = uuid.uuid4().hex
        started = time.monotonic_ns()

        def report_timing(timing):
            value = {'schema': 'sol-custody-receive-timing-r15', 'operationID': operation_id,
                     'executionHost': binding['executionHost'], 'bindingSHA256': options.binding_sha256,
                     'checkpointID': receipt['checkpointID'], 'ciphertextBytes': receipt['ciphertextBytes'],
                     'observedAt': c.now(), 'elapsedToAckAttemptMilliseconds': (time.monotonic_ns() - started) // 1_000_000,
                     'remoteAcknowledgmentObserved': False, **timing}
            c.save_new(diagnostics / (operation_id + '.receive-timing.json'), value)
            print(c.encode(value).decode().strip(), flush=True)

        custody_receive_r15.receive(module, args, receipt, report_timing)
        durable_record(args, receipt)
    return custody_scheduler_r15.run(module, arguments(), receive, prune)


if __name__ == '__main__':
    try:
        raise SystemExit(main())
    except KeyboardInterrupt:
        print('{"status":"interrupted"}', flush=True); raise SystemExit(130)
    except Exception:
        print('{"status":"custody_r11_stopped_for_reconciliation","automaticRestart":false}', flush=True)
        raise SystemExit(2)
