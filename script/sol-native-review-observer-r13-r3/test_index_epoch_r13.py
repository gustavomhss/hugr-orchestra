"""Synthetic qualification of strict index semantics, failclosed staging and readonly observer framing."""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import struct
import sys
import tempfile
import types
import unittest
from unittest import mock

import index_stat_epoch_r13 as e
import native_observer_r13 as observer
import native_recovery_r13 as native

def index_bytes(delta=0, names=(b'alpha', b'beta'), extension=b'fixture!'):
    data = bytearray(b'DIRC' + struct.pack('>II', 2, len(names)))
    for name in names:
        entry = struct.pack('>10I', *(tuple(i + delta for i in range(1, 7)) + (0o100644, 1000, 1000, 12)))
        entry += b'\x11' * 20 + struct.pack('>H', len(name)) + name + b'\0'
        entry += b'\0' * ((-len(entry)) % 8)
        data.extend(entry)
    data.extend(b'TREE' + struct.pack('>I', len(extension)) + extension)
    return bytes(data) + hashlib.sha1(data).digest()

def changed(raw, offset, value):
    result = bytearray(raw[:-20])
    result[offset:offset + len(value)] = value
    return bytes(result) + hashlib.sha1(result).digest()

class ComparisonTests(unittest.TestCase):
    def setUp(self):
        self.original = index_bytes()
        self.observed = index_bytes(20)
        self.start = 12

    def test_only_the_six_stat_fields_are_accepted(self):
        value = e.compare_bytes(self.original, self.observed)
        self.assertEqual(value['changedFieldCounts'], {name: 2 for name in e.ALLOWED_FIELDS})
        self.assertEqual(value['changedEntries'], 2)
        self.assertTrue(value['pathsObjectIDsModesFlagsStagesPaddingUidGidSizeUnchanged'])
        self.assertEqual(value['extensions'][0]['signature'], 'TREE')

    def test_uid_gid_and_size_changes_are_refused(self):
        for offset in (28, 32, 36):
            with self.subTest(offset=offset), self.assertRaises(ValueError):
                e.compare_bytes(self.original, changed(self.observed, self.start + offset, struct.pack('>I', 999)))

    def test_mode_object_and_assume_valid_changes_are_refused(self):
        for offset, value in ((24, struct.pack('>I', 0o100755)), (40, b'\x22'), (60, b'\x80')):
            with self.subTest(offset=offset), self.assertRaises(ValueError):
                e.compare_bytes(self.original, changed(self.observed, self.start + offset, value))

    def test_path_and_stage_changes_are_refused(self):
        for offset, value in ((62, b'z'), (60, b'\x10')):
            with self.subTest(offset=offset), self.assertRaises(ValueError):
                e.compare_bytes(self.original, changed(self.observed, self.start + offset, value))

    def test_nonzero_padding_is_refused(self):
        with self.assertRaises(ValueError):
            e.compare_bytes(self.original, changed(self.observed, self.start + 68, b'\x01'))

    def test_extension_changes_are_refused(self):
        with self.assertRaises(ValueError):
            e.compare_bytes(self.original, index_bytes(20, extension=b'different'))

    def test_bad_checksum_version_and_truncation_are_refused(self):
        values = [self.observed[:-1] + bytes([self.observed[-1] ^ 1]),
                  changed(self.observed, 4, struct.pack('>I', 3)), self.observed[:60]]
        for value in values:
            with self.subTest(bytes=len(value)), self.assertRaises(ValueError):
                e.compare_bytes(self.original, value)

    def test_count_duplicate_path_and_extended_flags_are_refused(self):
        values = [changed(self.observed, 8, struct.pack('>I', 3)),
                  index_bytes(20, names=(b'alpha', b'alpha')),
                  changed(self.observed, self.start + 60, b'\x40')]
        for value in values:
            with self.subTest(digest=e.sha(value)), self.assertRaises(ValueError):
                e.compare_bytes(self.original, value)

    def test_generic_stat_equivalence_does_not_admit_an_unpinned_epoch(self):
        with self.assertRaises(ValueError):
            e.strict_comparison(self.original, self.observed)

    def test_normalization_keeps_uid_gid_size_and_checksum_separate(self):
        parsed = e.parse_index(self.original)
        normalized = parsed['normalized']
        self.assertEqual(normalized[12:36], b'\0' * 24)
        self.assertEqual(normalized[36:52], self.original[36:52])
        self.assertEqual(len(normalized), len(self.original) - 20)
        self.assertEqual(e.sha(normalized), e.compare_bytes(self.original, self.observed)['normalizedContentSHA256'])

class EpochFixture(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.base = Path(self.temp.name).resolve()
        self.root = self.base / 'host'; self.case = self.base / 'case'
        self.root.mkdir(mode=0o700); self.case.mkdir(mode=0o700)
        (self.root / 'operator').mkdir(mode=0o700); (self.case / '.git').mkdir()
        (self.root / 'operator/transport-r13').mkdir(mode=0o700)
        (self.root / 'operator/native-recovery-r13').mkdir(mode=0o700)
        self.original = index_bytes(); self.observed = index_bytes(20)
        self.index = self.case / '.git/index'
        self.index.write_bytes(self.observed); self.index.chmod(0o644)
        self.job = self.root / 'operator/actions-job-id'
        self.job.write_text('456\n'); self.job.chmod(0o600)
        kept = self.root / 'operator/kept.txt'
        kept.write_bytes(b'unchanged'); kept.chmod(0o600)
        facts = self.root / 'operator/transport-r13/native-boundary-facts.json'
        facts.write_bytes(b'{}'); facts.chmod(0o600)
        self.helper_path = self.root / e.HELPER_RELATIVE
        self.helper_source = (
            "def state(b, require_database=False):\n"
            "    need(require_database is False, 'Separate native database boundary required')\n"
            "    validate_binding(b)\n"
            "    case = verify_case(b)\n"
            "    return {'currentCase': case, 'otherCheck': non_case_check(b)}\n")
        self.helper_path.write_text(self.helper_source); self.helper_path.chmod(0o400)
        parsed = e.compare_bytes(self.original, self.observed)
        updates = {'ROOT': self.root, 'CASE': self.case, 'ORIGINAL_SHA256': e.sha(self.original),
                   'OBSERVED_SHA256': e.sha(self.observed), 'NORMALIZED_SHA256': parsed['normalizedContentSHA256'],
                   'INDEX_BYTES': len(self.original), 'ENTRY_COUNT': 2, 'EXPECTED_EXTENSIONS': parsed['extensions'],
                   'RESTORE_HELPER_SHA256': e.sha(self.helper_source.encode())}
        self.addCleanup(mock.patch.stopall)
        for name, value in updates.items():
            mock.patch.object(e, name, value).start()
        mock.patch.dict(os.environ, {'GITHUB_RUN_ID': '123', 'GITHUB_RUN_ATTEMPT': '1'}).start()
        self.host = {'runID': 123, 'jobID': 456, 'attempt': 1}
        self.pins = {'bindingSHA256': 'a' * 64, 'transportMapSHA256': 'b' * 64,
                     'restorationReadbackSHA256': 'c' * 64}
        self.binding = {'currentCase': {'head': 'h', 'tree': 't', 'branch': 'DETACHED',
            'indexSHA256': e.ORIGINAL_SHA256, 'refsSHA256': e.sha(b'refs'), 'statusSHA256': e.sha(b''),
            'overlays': []}, 'gitSymbolicRefs': [], 'materializedSupplement': {'manifestSHA256': 'f' * 64}}
        self.rows = [{'path': str(self.index), 'bytes': len(self.original), 'sha256': e.ORIGINAL_SHA256, 'mode': 0o644},
                     {'path': str(kept), 'bytes': 9, 'sha256': e.sha(b'unchanged'), 'mode': 0o600}]
        helper = types.ModuleType('fixture_original_restore')
        helper.__file__ = str(self.helper_path); helper.TRANSPORT = self.root / 'operator/transport-r13'
        helper.SOURCE_HOST = {'runID': 10}; helper.LEGACY_MANIFEST_SHA = 'd' * 64
        helper.need = e.need; helper.encoded = e.encoded
        helper.validate_binding = lambda binding: self.assertEqual(binding, self.binding)
        helper.validate_facts = lambda raw, binding: self.assertEqual(raw, b'{}')
        helper.load_legacy = lambda: object()
        helper.read_manifests = lambda binding, legacy: ({}, self.rows)
        helper.regular = lambda path: e.regular(path)
        helper.hash_file = lambda path: e.regular(Path(path))[1]
        helper.non_case_check = lambda binding: 'preserved-non-case-check'
        helper.verify_case = lambda binding: dict(binding['currentCase'])
        def git(path, *args):
            self.assertEqual(path, self.case)
            known = {('rev-parse', '--abbrev-ref', 'HEAD'): b'HEAD\n',
                     ('rev-parse', 'HEAD'): b'h\n', ('rev-parse', 'HEAD^{tree}'): b't\n',
                     ('show-ref', '--head'): b'refs',
                     ('status', '--porcelain=v1', '--untracked-files=all'): b'',
                     ('-c', 'diff.autoRefreshIndex=false', 'diff', 'HEAD', '--'): b'',
                     ('-c', 'diff.autoRefreshIndex=false', 'diff', '--cached', '--'): b'',
                     ('for-each-ref', '--format=%(refname)\t%(symref)'): b''}
            return known[args]
        helper.git = git
        exec(compile(self.helper_source, str(self.helper_path), 'exec'), helper.__dict__)
        self.helper = helper
        self.context = {'mapping': {'executionHost': self.host}, 'hashes': self.pins,
                        'binding': self.binding, 'helper': helper}
        self.manifest = '9' * 64
        admission = {'state': 'admitted', 'nativeInputCreated': True, 'httpStatus': 200,
            'requestSHA256': e.REQUEST_SHA256, 'nativeSourceManifestSHA256': e.NATIVE_MANIFEST,
            'executionHost': self.host, 'transportPins': self.pins}
        self.admission_path = self.root / e.ADMISSION_RELATIVE
        self.admission_path.write_bytes(e.encoded(admission)); self.admission_path.chmod(0o600)
        self.target = self.root / e.EPOCH_RELATIVE

    def stage(self):
        return e.stage(self.context, self.manifest, self.original)

    def replace_receipt(self, value):
        path = self.target / 'readback.json'
        path.chmod(0o600); path.write_bytes(e.encoded(value)); path.chmod(0o400)

    def test_stage_is_exclusive_readonly_and_preserves_actual_index_metadata(self):
        before = e.regular(self.index, 0o644)
        value = self.stage()
        self.assertEqual(e.regular(self.index, 0o644), before)
        self.assertEqual(e.regular(self.target / 'original-index.raw', 0o400)[0], self.original)
        self.assertEqual(value['receipt']['strictComparison'], e.expected_comparison())
        self.assertFalse(value['receipt']['canonicalIndexWritten'])
        self.assertFalse(value['receipt']['nativeInputSubmitted'])

    def test_observation_never_creates_a_missing_epoch(self):
        with self.assertRaises((ValueError, FileNotFoundError)):
            e.verify_epoch(self.context, self.manifest)
        self.assertFalse(self.target.exists())

    def test_partial_and_complete_existing_targets_refuse_new_stage(self):
        self.target.mkdir(mode=0o700)
        with self.assertRaises(ValueError):
            self.stage()
        self.target.rmdir()
        self.stage()
        with self.assertRaises(ValueError):
            self.stage()

    def test_wrong_actual_host_refuses_before_any_copy(self):
        with mock.patch.dict(os.environ, {'GITHUB_RUN_ID': '999'}), self.assertRaises(ValueError):
            self.stage()
        self.assertFalse(self.target.exists())

    def test_original_copy_mode_or_bytes_tamper_is_refused(self):
        self.stage()
        path = self.target / 'original-index.raw'
        path.chmod(0o600)
        with self.assertRaises(ValueError):
            e.verify_epoch(self.context, self.manifest)
        path.write_bytes(self.observed); path.chmod(0o400)
        with self.assertRaises(ValueError):
            e.verify_epoch(self.context, self.manifest)

    def test_any_new_canonical_index_epoch_is_refused(self):
        self.stage()
        self.index.write_bytes(index_bytes(40))
        with self.assertRaises(ValueError):
            e.verify_epoch(self.context, self.manifest)

    def test_posttask_receipt_checks_every_strict_comparison_field(self):
        value = self.stage()['receipt']
        for key, bad in (('schema', 'forged'), ('sha1ChecksumsValid', False),
                         ('allowedStatFields', ['uid']), ('changedEntries', 1), ('extensions', []),
                         ('onlyAllowedStatCacheFieldsChanged', False)):
            changed_receipt = json.loads(json.dumps(value))
            changed_receipt['strictComparison'][key] = bad
            self.replace_receipt(changed_receipt)
            with self.subTest(key=key), self.assertRaises(ValueError):
                e.receipt_readback(self.context, self.manifest)
        self.replace_receipt(value)

    def test_posttask_receipt_checks_staged_index_descriptor(self):
        value = self.stage()['receipt']
        for key, bad in (('path', '/elsewhere'), ('sha256', '0' * 64), ('bytes', 1), ('mode', 0o600), ('nlink', 2)):
            changed_receipt = json.loads(json.dumps(value))
            changed_receipt['observedIndexAtStage'][key] = bad
            self.replace_receipt(changed_receipt)
            with self.subTest(key=key), self.assertRaises(ValueError):
                e.receipt_readback(self.context, self.manifest)

    def test_posttask_receipt_is_historical_and_does_not_claim_current_index(self):
        value = self.stage()
        self.index.unlink()
        retained = e.receipt_readback(self.context, self.manifest)
        self.assertEqual(retained['readbackSHA256'], value['readbackSHA256'])
        self.assertNotIn('verification', retained)

    def test_adapted_state_is_isolated_and_explicit_cohort_accounts_for_one_index(self):
        self.stage()
        old_state, old_verify = self.helper.state, self.helper.verify_case
        adapted, _ = e.adapt_context(self.context, self.manifest)
        state = adapted['helper'].state(self.binding, False)
        self.assertEqual(state['currentCase']['indexSHA256'], e.OBSERVED_SHA256)
        self.assertEqual(state['otherCheck'], 'preserved-non-case-check')
        self.assertIs(self.helper.state, old_state)
        self.assertIs(self.helper.verify_case, old_verify)
        self.assertEqual(self.helper.state(self.binding)['currentCase']['indexSHA256'], e.ORIGINAL_SHA256)
        cohort = adapted['helper'].verify_cohort_files(self.binding)
        self.assertEqual(cohort['checkedUnchangedMembers'], 1)
        self.assertEqual(cohort['epochVerifiedIndexMembers'], 1)
        self.assertFalse(cohort['canonicalIndexBytesUnchanged'])
        kept = Path(self.rows[1]['path']); kept.write_bytes(b'changed!!')
        with self.assertRaises(ValueError):
            adapted['helper'].verify_cohort_files(self.binding)

class ObserverTests(unittest.TestCase):
    def test_exact_bootstrap_forces_observe_and_never_creates_historical_view(self):
        value = observer.remote_bootstrap(native.REMOTE_BOOTSTRAP)
        compile(value, '<synthetic-observer-bootstrap>', 'exec')
        self.assertIn("payload['phase'] != 'observe'", value)
        self.assertNotIn('native_view.ensure_view(', value)
        self.assertIn("if bundle['observerPhase'] == 'stage':", value)
        self.assertIn("context, verified_epoch = index_epoch.adapt_context(original_context, observer_manifest)", value)

    def test_changed_or_duplicate_bootstrap_anchors_are_refused(self):
        with self.assertRaises(ValueError):
            observer.remote_bootstrap(native.REMOTE_BOOTSTRAP + '\n')
        with self.assertRaises(ValueError):
            observer.replace_once('x x', 'x', 'y')

    def test_observation_provenance_keeps_original_admission_and_operation(self):
        value = observer.adapter_value({'operationSHA256': 'a' * 64}, 'b' * 64, b'helper')
        self.assertEqual(value['nativeAdmissionSourceManifestSHA256'], e.NATIVE_MANIFEST)
        self.assertEqual(value['sourceManifestSHA256'], 'b' * 64)
        self.assertEqual(value['nativeOperationSHA256'], 'a' * 64)
        self.assertEqual(value['contractSHA256'], observer.ORIGINAL_CONTRACT_SHA256)
        self.assertFalse(value['admissionAllowed'])
        self.assertFalse(value['canonicalIndexWritesAllowed'])

    def test_cli_has_no_admission_or_inspection_phase(self):
        for phase in ('admit', 'inspect'):
            error = io.StringIO()
            with mock.patch.object(sys, 'argv', ['native_observer_r13.py', phase]), contextlib.redirect_stderr(error):
                with self.assertRaises(SystemExit) as caught:
                    observer.main()
            self.assertEqual(caught.exception.code, 2)
            self.assertIn('invalid choice', error.getvalue())

if __name__ == '__main__':
    unittest.main()
