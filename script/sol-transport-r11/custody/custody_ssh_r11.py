#!/usr/bin/env python3
"""Pinned custody-only SSH adapter; exec preserves the qualified timeout boundary."""
import sys
sys.dont_write_bytecode = True
import os
from pathlib import Path
import re
import custody_common_r11 as c


def main():
    os.umask(0o077)
    c.need(len(sys.argv) == 3, 'Expected run ID and one qualified command')
    binding, _ = c.load_binding(os.environ['SOL_CUSTODY_R11_BINDING'], os.environ['SOL_CUSTODY_R11_BINDING_SHA256'],
                                os.environ['SOL_CUSTODY_R11_MANIFEST_SHA256'])
    c.need(sys.argv[1] == str(binding['executionHost']['runID']), 'Adapter run differs')
    operation = os.environ['SOL_CUSTODY_R11_OPERATION_ID']
    c.need(re.fullmatch(r'[0-9a-f]{32}', operation), 'Actual operation ID required')
    module = c.qualified(binding)
    phase, identifier = c.classify_command(sys.argv[2], binding, module)
    directory = c.private_directory(binding['diagnosticDirectory'])
    requested = c.parse(c.regular(directory / (operation + '.request.json'), True).read_bytes())
    c.need(requested['executionHost'] == binding['executionHost'] and requested['operationID'] == operation
           and requested['phase'] == phase and requested['checkpointID'] == identifier
           and requested['bindingSHA256'] == os.environ['SOL_CUSTODY_R11_BINDING_SHA256'], 'Operation request differs')
    if phase == 'ack':
        # The qualified receive already verified ciphertext. Refuse an ACK without its exact durable local record.
        import shlex
        ack = c.parse(shlex.split(sys.argv[2])[4])
        local = c.parse(c.regular(Path(binding['checkpointDirectory']) / ('checkpoint-' + identifier + '.local-ack.json'), True).read_bytes())
        c.need(local == ack, 'Durable local ACK absent or different')
    argv = c.ssh_arguments(binding, sys.argv[2])
    c.save_new(directory / (operation + '.started.json'), {'schema': 'sol-custody-ssh-start-r11',
               'startedAt': c.now(), 'pid': os.getpid(), 'operationID': operation, 'executionHost': binding['executionHost'],
               'phase': phase, 'checkpointID': identifier, 'routeDirectory': binding['routeDirectory'],
               'routeSHA256': binding['routeSHA256'], 'cloudflaredSHA256': binding['cloudflaredSHA256'],
               'serverAliveInterval': c.KEEPALIVE_INTERVAL, 'serverAliveCountMax': c.KEEPALIVE_COUNT})
    fd = os.open(directory / (operation + '.stderr.private.log'), os.O_WRONLY | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    os.dup2(fd, 2); os.close(fd)
    # No wrapper child remains: the qualified subprocess timeout still targets this actual SSH process.
    os.execv(argv[0], argv)


if __name__ == '__main__':
    try:
        main()
    except Exception:
        print('Custody transport refused; inspect private operation receipts.', file=sys.stderr)
        raise SystemExit(2)
