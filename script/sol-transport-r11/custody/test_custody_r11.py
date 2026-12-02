"""Pure fixtures for GitHub Actions Linux. No SSH, network, credentials or live data."""
import sys
sys.dont_write_bytecode = True
import copy
import os
import shlex
import unittest
from unittest import mock
from pathlib import Path
from types import SimpleNamespace
import custody_common_r11 as c


class CustodyGuards(unittest.TestCase):
    def setUp(self):
        self.host = {'runID': 99999999999, 'jobID': 88888888888, 'attempt': 1,
                     'workflowSource': 'a' * 40, 'branch': 'sol-v10-transport'}
        self.cp = {'sourceKind': 'final-artifact', 'checkpointID': 'b' * 32,
                   'ciphertextSHA256': 'c' * 64, 'ciphertextBytes': 1234,
                   'artifactID': 123, 'artifactDigest': 'd' * 64}
        self.mapping = {'executionHost': self.host, 'parentSessionID': c.SESSION, 'projectID': c.PROJECT,
                        'hostRoot': c.REMOTE_ROOT, 'caseDirectory': c.CASE_DIRECTORY,
                        'runtime': {'commit': c.RUNTIME, 'tree': c.RUNTIME_TREE},
                        'pairedCheckpoint': self.cp, 'bindingSHA256': 'e' * 64, 'helperSHA256': 'f' * 64,
                        'bootstrapControllerReadbackSHA256': '0' * 64,
                        'boundary': {'sessions': [{'id': c.SESSION}]}}
        self.module = SimpleNamespace(REMOTE_SAVE='exact-save-fixture', REMOTE_ACK='exact-ack-fixture')

    def test_actual_host_and_mapping_are_accepted(self):
        c.validate_host(self.host)
        c.validate_mapping(self.mapping, self.host, self.cp)

    def test_retired_host_cannot_restart(self):
        for old in c.RETIRED_RUNS:
            with self.subTest(run=old), self.assertRaises(ValueError):
                c.validate_host({**self.host, 'runID': old})

    def test_boolean_host_id_is_not_an_integer_identity(self):
        with self.assertRaises(ValueError):
            c.validate_host({**self.host, 'attempt': True})

    def test_unrelated_or_retired_branch_is_refused(self):
        for branch in ('sol-tutubom-v10', 'fixture-host', 'main'):
            with self.subTest(branch=branch), self.assertRaises(ValueError):
                c.validate_host({**self.host, 'branch': branch})

    def test_extra_host_fields_refused(self):
        with self.assertRaises(ValueError):
            c.validate_host({**self.host, 'fallbackRunID': 1})

    def test_wrong_job_mapping_refused(self):
        wrong = copy.deepcopy(self.mapping); wrong['executionHost']['jobID'] += 1
        with self.assertRaises(ValueError):
            c.validate_mapping(wrong, self.host, self.cp)

    def test_runtime_drift_refused(self):
        wrong = copy.deepcopy(self.mapping); wrong['runtime']['commit'] = '1' * 40
        with self.assertRaises(ValueError):
            c.validate_mapping(wrong, self.host, self.cp)

    def test_periodic_checkpoint_cannot_claim_artifact(self):
        wrong = copy.deepcopy(self.mapping); wrong['pairedCheckpoint']['sourceKind'] = 'owner-periodic'
        with self.assertRaises(ValueError):
            c.validate_mapping(wrong, self.host, wrong['pairedCheckpoint'])

    def test_duplicate_or_missing_parent_session_refused(self):
        for rows in ([{'id': c.SESSION}, {'id': c.SESSION}], [{'id': 'some-other-session'}], []):
            wrong = copy.deepcopy(self.mapping); wrong['boundary']['sessions'] = rows
            with self.subTest(rows=rows), self.assertRaises(ValueError):
                c.validate_mapping(wrong, self.host, self.cp)

    def test_duplicate_json_key_refused(self):
        with self.assertRaises(ValueError):
            c.parse('{"runID":1,"runID":2}')

    def test_nonfinite_json_refused(self):
        with self.assertRaises(ValueError):
            c.parse('{"receivedAt":NaN}')

    def test_pinned_route_exact_identity(self):
        c.validate_route_text('fixture.trycloudflare.com', 'runner', 'fixture.trycloudflare.com ssh-ed25519 AAAA')
        for host, account, keys in [
            ('evil.example.com', 'runner', 'evil.example.com ssh-ed25519 AAAA'),
            ('fixture.trycloudflare.com', 'root', 'fixture.trycloudflare.com ssh-ed25519 AAAA'),
            ('fixture.trycloudflare.com', 'runner', 'other.trycloudflare.com ssh-ed25519 AAAA'),
            ('fixture.trycloudflare.com', 'runner', 'fixture.trycloudflare.com ssh-ed25519 AAAA\nother ssh-ed25519 BBBB'),
        ]:
            with self.subTest(host=host, account=account), self.assertRaises(ValueError):
                c.validate_route_text(host, account, keys)

    def test_actual_ssh_keygen_runner_comment_shape_is_accepted(self):
        # Same four-field/comment form emitted by this actual Actions ssh-keygen.
        c.validate_route_text('fixture.trycloudflare.com', 'runner',
                              'fixture.trycloudflare.com ssh-ed25519 AAAA runner@ip-10-0-131-24\n')

    def test_optional_comment_never_allows_wrong_pinned_host_key(self):
        directory = Path('/private/tmp/sol-native-reopen') / ('host-' + str(self.host['runID']))
        correct = {'hostname': b'fixture.trycloudflare.com\n', 'username': b'runner\n',
                   'known_hosts': b'fixture.trycloudflare.com ssh-ed25519 AAAA runner@ip-10-0-131-24\n'}
        changed = {**correct, 'known_hosts': correct['known_hosts'].replace(b' AAAA ', b' BBBB ')}
        binding = {'executionHost':self.host, 'routeDirectory':str(directory),
                   'routeSHA256':{name:c.sha(raw) for name,raw in correct.items()},
                   'cloudflaredPath':'/private/tmp/sol-native-reopen/cloudflared','cloudflaredSHA256':'1'*64}
        def regular(path, private=False):
            return SimpleNamespace(read_bytes=lambda:changed[Path(path).name])
        with mock.patch.object(Path,'resolve',lambda path,strict=False:path), \
             mock.patch.object(Path,'is_symlink',return_value=False), \
             mock.patch.object(c,'regular',side_effect=regular):
            with self.assertRaisesRegex(ValueError,'Pinned route changed'):
                c.route(binding)

    def test_optional_comment_rejects_wrong_identity_or_extra_fields(self):
        for line in (
            'other.trycloudflare.com ssh-ed25519 AAAA runner@ip-10-0-131-24',
            'fixture.trycloudflare.com ssh-rsa AAAA runner@ip-10-0-131-24',
            'fixture.trycloudflare.com ssh-ed25519 AAAA root@ip-10-0-131-24',
            'fixture.trycloudflare.com ssh-ed25519 AAAA runner@ip/other',
            'fixture.trycloudflare.com ssh-ed25519 AAAA runner@ip-10-0-131-24 extra',
        ):
            with self.subTest(line=line), self.assertRaises(ValueError):
                c.validate_route_text('fixture.trycloudflare.com','runner',line)

    def test_qualified_capture_template_is_exact(self):
        command = shlex.join(['python3', '-c', self.module.REMOTE_SAVE, c.REMOTE_ROOT, c.PROJECT,
                              c.SESSION, 'age1' + 'q' * 58, 'running', 'operator/sol-native-checkpoint.py'])
        self.assertEqual(c.classify_command(command, {}, self.module), ('capture', None))
        with self.assertRaises(ValueError):
            c.classify_command(command.replace('exact-save-fixture', 'arbitrary-remote-source'), {}, self.module)

    def test_receipt_and_ciphertext_only_inside_exact_root(self):
        for suffix, phase in [('age', 'ciphertext'), ('receipt.json', 'receipt')]:
            path = c.REMOTE_ROOT + '/checkpoint-out/checkpoint-' + 'b' * 32 + '.' + suffix
            self.assertEqual(c.classify_command(shlex.join(['cat', '--', path]), {}, self.module), (phase, 'b' * 32))
        for path in ['/etc/passwd', c.REMOTE_ROOT + '/checkpoint-out/../server-password',
                     c.REMOTE_ROOT + '/checkpoint-out/checkpoint-bad.age']:
            with self.subTest(path=path), self.assertRaises(ValueError):
                c.classify_command(shlex.join(['cat', '--', path]), {}, self.module)

    def test_ack_requires_durable_claim_and_exact_fields(self):
        ack = {'format': 'orchestra-checkpoint-custody-v1', 'checkpointID': 'b' * 32,
               'ciphertextSHA256': 'c' * 64, 'ciphertextBytes': 1234, 'operatorFilesDurable': True}
        def command(value):
            return shlex.join(['python3', '-c', self.module.REMOTE_ACK, c.REMOTE_ROOT, c.encode(value).decode()])
        self.assertEqual(c.classify_command(command(ack), {}, self.module), ('ack', 'b' * 32))
        for bad in ({**ack, 'operatorFilesDurable': False}, {**ack, 'receivedAt': 999}, {**ack, 'ciphertextBytes': True}):
            with self.subTest(bad=bad), self.assertRaises(ValueError):
                c.classify_command(command(bad), {}, self.module)

    def test_arbitrary_remote_command_refused(self):
        for command in ['echo ok', 'ssh another-host', 'python3 -c print(1)', 'cat -- /etc/passwd']:
            with self.subTest(command=command), self.assertRaises(ValueError):
                c.classify_command(command, {}, self.module)

    def test_diagnostic_status_cannot_carry_raw_stderr(self):
        args = {'phase': 'ciphertext', 'checkpoint_id': 'b' * 32, 'status': 'ssh_transport_retry',
                'started_at': '2026-12-02T00:00:00Z', 'finished_at': '2026-12-02T00:00:01Z',
                'elapsed_ms': 1000, 'stderr_file': 'fixture.stderr.private.log', 'stderr_bytes': 50,
                'stderr_sha256': 'c' * 64}
        observation = c.safe_observation(**args)
        self.assertFalse(observation['rawStderrPrinted'])
        self.assertFalse(observation['commandPrinted'])
        self.assertNotIn('stderr', observation)
        self.assertNotIn('command', observation)
        with self.assertRaises(ValueError):
            c.safe_observation(**{**args, 'status': 'ssh failed with secret=value'})


if __name__ == '__main__':
    if os.environ.get('GITHUB_ACTIONS') != 'true' or os.environ.get('RUNNER_OS') != 'Linux':
        raise SystemExit('Run these fixtures only on GitHub Actions Linux.')
    unittest.main()
